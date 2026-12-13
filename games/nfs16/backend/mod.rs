// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Need for Speed (2015): this game's side of the launcher's backend, as a
//! Tauri plugin named after the game's id (docs/GAME-MODULES.md). The
//! window calls its commands as `plugin:nfs16|<command>`.
//!
//! The window never talks to the game itself. Everything goes through
//! `Afterhours.exe`, the single executable published by the afterhours-2015
//! repository and bundled here at the exact release pinned in
//! `../server-pin.json`: `check --json` for preflight, `status --json` for the
//! current session, `stop --json` to end it, and `setup`, `serve` or `start`
//! to run one. A server that reports `api` serves its session over HTTP on
//! this PC, and the window follows and stops it there, as it would a server
//! on another PC. That keeps the safety logic (path rules, digests, process
//! ownership, routing) in one place, and the session supervisor in its own
//! process.
//!
//! [`server`] decides which executable runs, [`cli`] runs it and turns its
//! output into events, [`connection`] follows a session through its API and
//! stops it when the window closes, [`settings`] stores what the game
//! remembers (its slice of the launcher's settings file), [`data`] reads the
//! data directory's session records and copies saves aside, [`updates`]
//! answers the launcher's updater, [`reads`] runs the read-only commands
//! behind the profile and logs screens, [`images`] runs `car-images` and
//! `map-images` and scopes the asset protocol to their folders, and
//! [`detect`] guesses where the game is installed.

pub mod cli;
pub mod connection;
pub mod connlog;
pub mod data;
pub mod detect;
pub mod icon;
pub mod images;
pub mod mods;
mod presence;
mod profile;
pub mod reads;
pub mod server;
pub mod servers;
pub mod settings;
mod story;
mod support;
pub mod updates;

use std::sync::{
    Mutex,
    atomic::{AtomicBool, Ordering},
};
use tauri::{
    AppHandle, Emitter, Manager, RunEvent, WindowEvent,
    plugin::{Builder, TauriPlugin},
};

/// The game's id: this plugin's name, the game's key in the settings file,
/// and its folder under `games/`, in the repository and beside the launcher.
pub const ID: &str = "nfs16";

/// A file or folder of this game in the launcher's config directory: under
/// `games/nfs16` there, as its server and notices are under `games/nfs16`
/// beside the launcher.
pub(crate) fn config_path(app: &AppHandle, name: &str) -> Result<std::path::PathBuf, String> {
    let profile = crate::profiles::for_game(app, ID)?;
    if !profile.inherits_installation {
        return Ok(profile.directory.join(name));
    }
    let config = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("no config directory: {e}"))?;
    Ok(homed(&config, name))
}

/// `name` in this game's folder of `config`. One a launcher from before
/// games had folders kept at the top of `config` is moved there first; one
/// that cannot be moved is used where it is, so nothing is lost.
fn homed(config: &std::path::Path, name: &str) -> std::path::PathBuf {
    let own = config.join("games").join(ID).join(name);
    let old = config.join(name);
    if own.exists() || !old.exists() {
        return own;
    }
    let moved = own
        .parent()
        .is_some_and(|parent| std::fs::create_dir_all(parent).is_ok())
        && std::fs::rename(&old, &own).is_ok();
    if moved { own } else { old }
}

/// State shared by every command of this game: its settings and the running
/// session, if any.
pub struct AppState {
    presence: presence::Presence,
    /// As saved. Read through [`AppState::settings`], which applies the
    /// game folder decision.
    pub settings: Mutex<settings::Settings>,
    pub session: Mutex<Option<cli::RunningSession>>,
    /// The session followed through its API, this window's own or one it
    /// found running.
    pub connection: Mutex<Option<connection::Live>>,
    /// Closing waits for the window's own server to stop.
    pub closing: AtomicBool,
    /// The folder holding this launcher's executable.
    pub launcher_dir: Option<std::path::PathBuf>,
    /// Your servers: the ones on other PCs and which one is in use.
    pub servers: Mutex<servers::Servers>,
    /// What each saved server last answered a check with, by id, so only
    /// a change is written to its log.
    pub health: Mutex<std::collections::HashMap<String, String>>,
}

impl AppState {
    /// Where the game folder in use comes from, for these saved settings:
    /// the launcher's own folder when it holds `NFS16.exe` (a copy placed in
    /// the game folder), else the saved one. The folder is only read.
    pub fn game_folder(&self, stored: &settings::Settings) -> detect::GameFolder {
        detect::game_folder(
            self.launcher_dir.as_deref(),
            stored.game_dir.as_deref(),
            std::path::Path::is_file,
        )
    }

    /// Where the followed session's API answers, if one is followed.
    pub fn endpoint(&self) -> Option<connection::Endpoint> {
        self.connection
            .lock()
            .ok()?
            .as_ref()
            .map(|live| live.endpoint.clone())
    }

    /// The server the window reaches by address and token: another PC's,
    /// or this PC's own once the launcher has started it with the API.
    /// While there is one, the window asks it everything and runs no
    /// command and reads no server file.
    pub fn server_endpoint(&self) -> Option<connection::Endpoint> {
        let settings = self.settings();
        match (&settings.server, &settings.local_api) {
            (Some(remote), _) => connection::Endpoint::remote(remote).ok(),
            (None, Some(api)) => Some(connection::Endpoint::local(api, settings.share_address)),
            (None, None) => None,
        }
    }

    /// Whether the session this window started still runs, and if so
    /// whether it reports through the API.
    pub fn window_session(&self) -> Option<bool> {
        let mut guard = self.session.lock().ok()?;
        let running = guard.as_mut()?;
        running.is_running().then_some(running.api)
    }

    /// Whether the session this window started still runs.
    pub fn window_session_runs(&self) -> bool {
        self.window_session().is_some()
    }

    /// The settings in use, with the game folder decision applied.
    pub fn settings(&self) -> settings::Settings {
        let stored = self.settings.lock().map(|s| s.clone()).unwrap_or_default();
        settings::effective(&stored, &self.game_folder(&stored))
    }
}

/// Whether this process was started as one of this game's helpers and has
/// run as one. The launcher asks before it opens a window; this game has
/// none (its Discord presence is the launcher's, src/presence).
pub fn entry() -> bool {
    false
}

/// Closing the launcher stops its own server: it asks the session to stop
/// through its API, waits until it is over, then closes. A session started
/// without the API writes to pipes this process reads, and breaking them
/// could end a live game, so then the window stays until the session is
/// stopped.
fn close_requested(app: &AppHandle, api: &tauri::CloseRequestApi) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    // Only this PC's own server is stopped on close; the settings
    // say which server that is, not its address.
    let plan = connection::close_plan(
        state.window_session(),
        connection::follows_own(state.settings().server.as_ref(), state.endpoint().is_some()),
        state.closing.load(Ordering::SeqCst),
    );
    match plan {
        connection::ClosePlan::Close => {}
        connection::ClosePlan::Refuse => {
            api.prevent_close();
            let _ = app.emit("close-blocked", ());
        }
        connection::ClosePlan::Wait => api.prevent_close(),
        connection::ClosePlan::StopThenClose => {
            // A shared server may be in use by your other PCs:
            // ask whether to keep it running, unless the answer
            // was remembered.
            let shared = state.settings().share_address.is_some();
            let action = state
                .servers
                .lock()
                .map(|s| s.close_action)
                .unwrap_or_default();
            match connection::close_choice(shared, action) {
                connection::CloseChoice::Ask => {
                    api.prevent_close();
                    let _ = app.emit("close-ask", ());
                }
                connection::CloseChoice::Keep => {
                    connlog::record(
                        app,
                        servers::THIS_PC,
                        "Launcher closed; the shared server keeps running",
                        String::new(),
                    );
                }
                connection::CloseChoice::Stop => {
                    api.prevent_close();
                    state.closing.store(true, Ordering::SeqCst);
                    let _ = app.emit("closing", ());
                    connection::stop_then_close(app.clone());
                }
            }
        }
    }
}

/// This game's backend. The commands listed here are the ones the window
/// may call (the build reads this list for the plugin's permissions).
pub fn plugin() -> TauriPlugin<tauri::Wry> {
    Builder::new(ID)
        // Pictures and map tiles from the server's API (`GET /v1/content`).
        .register_asynchronous_uri_scheme_protocol("afterhours", |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            let path = request.uri().path().to_owned();
            std::thread::spawn(move || responder.respond(images::content_response(&app, &path)));
        })
        .setup(|app, _api| {
            // The launcher's one folder: newer releases of the server are kept
            // in it once downloaded, and a preview's own server data.
            let home = app.path().app_local_data_dir()?;
            // Its server, to the launcher's component API: the launcher
            // keeps it, and takes over what an earlier launcher left.
            match crate::components::registry::register(app, ID, server::package(), server::Hooks) {
                Ok(problems) => {
                    for problem in problems {
                        eprintln!(
                            "Afterhours: an earlier server copy was not taken over: {problem}"
                        );
                    }
                }
                Err(e) => eprintln!("Afterhours: the server is not registered: {e}"),
            }
            for problem in settings::move_preview_data(&home, &app.config().identifier) {
                eprintln!("Afterhours: a preview's server data was not moved: {problem}");
            }
            let settings = settings::load(app)?;
            let servers = servers::load(app, &settings)?;
            settings::move_discord_consent(app, &settings);
            let presence = presence::Presence::start(crate::presence::handle(app, ID), &settings);
            app.manage(AppState {
                presence,
                settings: Mutex::new(settings),
                session: Mutex::new(None),
                connection: Mutex::new(None),
                closing: AtomicBool::new(false),
                launcher_dir: detect::launcher_dir(),
                servers: Mutex::new(servers),
                health: Mutex::new(std::collections::HashMap::new()),
            });
            app.state::<crate::support::Providers>()
                .register(ID, support::sessions);
            let state = app.state::<AppState>();
            images::allow(app, &state.settings());
            Ok(())
        })
        .on_event(|app, event| {
            if let RunEvent::WindowEvent {
                event: WindowEvent::CloseRequested { api, .. },
                ..
            } = event
            {
                close_requested(app, api);
            }
        })
        .invoke_handler(tauri::generate_handler![
            settings::get_settings,
            settings::save_settings,
            settings::set_server,
            settings::set_sharing,
            detect::detect_game_dirs,
            icon::game_icon,
            mods::game_mods,
            mods::mod_screenshots,
            cli::run_check,
            cli::session_status,
            cli::start_session,
            cli::stop_session,
            cli::play_game,
            cli::connect_session,
            cli::world_settings,
            servers::servers_list,
            servers::server_check,
            servers::server_add,
            servers::server_use,
            servers::server_rename,
            servers::server_forget,
            servers::server_set_token,
            servers::servers_health,
            servers::set_close_action,
            servers::close_decision,
            servers::connection_log,
            images::car_images,
            images::map_images,
            data::recorded,
            data::open_folder,
            data::manage_save,
            updates::session_activity,
            updates::backup_saves,
            updates::info,
            reads::profile,
            reads::story,
            story::story_preview,
            story::story_apply,
            reads::profile_list,
            reads::sessions,
            reads::session_file,
            reads::open_session_folder,
            support::export_session,
        ])
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_games_files_live_in_its_own_folder_and_older_ones_move_there() {
        let config =
            std::env::temp_dir().join(format!("afterhours-gui-homed-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&config);
        std::fs::create_dir_all(&config).unwrap();
        let own = config.join("games").join(ID);

        // Nothing yet: the game's folder is where the file will be written.
        assert_eq!(homed(&config, "servers.json"), own.join("servers.json"));
        assert!(!own.exists(), "asking creates nothing");

        // A file and a folder from before games had folders move over, whole.
        std::fs::write(config.join("servers.json"), b"paired").unwrap();
        std::fs::create_dir_all(config.join("server-logs")).unwrap();
        std::fs::write(config.join("server-logs").join("this-pc.log"), b"line").unwrap();
        assert_eq!(homed(&config, "servers.json"), own.join("servers.json"));
        assert_eq!(std::fs::read(own.join("servers.json")).unwrap(), b"paired");
        assert!(!config.join("servers.json").exists());
        assert_eq!(homed(&config, "server-logs"), own.join("server-logs"));
        assert_eq!(
            std::fs::read(own.join("server-logs").join("this-pc.log")).unwrap(),
            b"line"
        );

        // The game's own copy wins over a stray older one, which is left alone.
        std::fs::write(config.join("servers.json"), b"stray").unwrap();
        assert_eq!(homed(&config, "servers.json"), own.join("servers.json"));
        assert_eq!(std::fs::read(own.join("servers.json")).unwrap(), b"paired");
        assert_eq!(
            std::fs::read(config.join("servers.json")).unwrap(),
            b"stray"
        );

        // The launcher's own settings file is not the game's to move.
        std::fs::write(config.join("settings.json"), b"{}").unwrap();
        assert!(config.join("settings.json").exists());
        std::fs::remove_dir_all(config).unwrap();
    }
}
