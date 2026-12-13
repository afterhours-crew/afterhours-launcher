// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The Rust side of the launcher window.
//!
//! The launcher itself is small: [`settings`] keeps the settings file (its
//! own settings, and a slice for each game), [`info`] says what this build
//! is, [`pin`] reads and checks the server releases games pin, and
//! [`startup`] reports a window that cannot open. Everything about a game is
//! in that game's backend, a Tauri plugin under `games/<id>/backend`
//! (docs/GAME-MODULES.md); [`games`] is the one place that names them, and it
//! is generated from `games/games.json`.
//!
//! The window's size, position and maximized state are remembered
//! separately (see [`WINDOW_STATE_FILE`]).

pub mod components;
pub mod diagnostics;
mod folders;
pub mod games;
pub mod home;
pub mod info;
pub mod pin;
pub mod presence;
pub mod profiles;
pub mod settings;
mod startup;
mod support;
pub mod time;

use tauri::Manager;
use tauri_plugin_window_state::StateFlags;

/// Where the window's size, position and maximized state are kept between
/// runs, beside `settings.json` in the app's config directory. Not part of
/// the settings: the window saves those whole, from its own copy.
/// The window starts hidden and is shown once restored, so it never jumps
/// from the default size; a remembered position that is on no connected
/// monitor any more is left to the system.
pub const WINDOW_STATE_FILE: &str = "window.json";

/// Build and run the application.
pub fn run() {
    // A game's Discord presence, or a game's own helper, runs in this
    // executable instead of the window.
    if presence::entry() || games::entry() {
        return;
    }
    let mut context = tauri::generate_context!();
    let startup = startup::Startup::new(
        &context.config().identifier,
        context
            .config()
            .app
            .windows
            .iter()
            .filter_map(|window| window.data_directory.clone())
            .collect(),
    );
    startup.install_hook();
    startup.stage("preparing portable launcher data");
    let home = home::prepare(context.config()).unwrap_or_else(|e| panic!("{e}"));
    context.config_mut().app.app_directories_override = Some(
        tauri::utils::config::AppDirectoriesOverride::Root(home.clone()),
    );
    startup.paths(Ok(home.clone()), Ok(home.clone()));
    diagnostics::init(&home);
    let setup_startup = startup.clone();
    let builder = tauri::Builder::default()
        .manage(support::Providers::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .with_filename(WINDOW_STATE_FILE)
                .build(),
        );
    #[cfg(any(target_os = "macos", target_os = "ios"))]
    let builder = builder.on_web_content_process_terminate(|_| {
        diagnostics::record("webview.terminated", Default::default())
    });
    // Each game's backend: its commands, its state and what it does when
    // the window closes.
    let app = games::plugins(builder)
        .setup(move |app| {
            setup_startup.stage("showing application window");
            // Created hidden and already restored by the window-state plugin.
            if let Some(window) = app.get_webview_window("main") {
                window.show()?;
                window.set_focus()?;
                #[cfg(windows)]
                diagnostics::webview::watch(app.handle().clone());
            }
            setup_startup.stage("loading launcher settings");
            settings::store(app.handle())?;
            presence::presences(app.handle());
            setup_startup.ready();
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            diagnostics::diagnostic_event,
            diagnostics::diagnostic_warning,
            support::save_support_report,
            support::open_support_reports,
            profiles::launcher_profiles,
            profiles::save_launcher_profiles,
            settings::launcher_settings,
            settings::save_launcher_settings,
            info::app_info,
            components::open_release_page,
            components::registry::components_installed,
            components::registry::component_info,
            components::registry::component_check,
            components::registry::component_download,
            components::registry::component_activate,
            components::registry::component_revert,
            components::registry::component_open_folder,
        ])
        .build(context)
        .expect("error while building the Afterhours launcher");
    startup.paths(
        app.path().app_local_data_dir().map_err(|e| e.to_string()),
        app.path().app_config_dir().map_err(|e| e.to_string()),
    );
    startup.stage("creating application window");
    app.run(|app, event| {
        // Every game's presence is cleared as the launcher exits.
        if let tauri::RunEvent::Exit = event {
            presence::presences(app).shutdown();
            diagnostics::close();
        }
    });
}
