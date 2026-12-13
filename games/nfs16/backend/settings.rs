// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What this game remembers between runs: where the game is, where the
//! data directory is, which server version last ran.
//! Its slice of the launcher's settings file (`games.nfs16`, kept by
//! `crate::settings`); a file from before games had modules held these at
//! its top, and is read as such. A missing or damaged slice yields defaults.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, State};

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// Installed Need for Speed (2015) directory.
    pub game_dir: Option<PathBuf>,
    /// Resolved from the bound profile at startup. Older files may name a legacy location.
    pub data_dir: Option<PathBuf>,
    /// The first-run wizard has been completed once.
    pub first_run_done: bool,
    /// An earlier launcher's opt-in to Discord presence, kept here; read
    /// once into the launcher's own setting ([`move_discord_consent`]) and
    /// never written again.
    #[serde(skip_serializing)]
    pub discord_presence: bool,
    /// Server tag of the last session this launcher started. A different
    /// bundled tag means an update arrived since, and the first start may
    /// rebuild the content cache.
    pub last_server_tag: Option<String>,
    /// Your server on another PC on your network, reached through its API;
    /// `None` is this PC's own server, which the launcher starts and stops.
    pub server: Option<RemoteServer>,
    /// This PC's own server's API, as the launcher starts it: the port and
    /// token it chooses, so it reaches its own server by address and token
    /// exactly as it reaches one on another PC. Created the first time it
    /// starts a server with the API.
    pub local_api: Option<LocalApi>,
    /// This PC's network address when your other PCs may use this server:
    /// the launcher then starts it with `--server-only --listen <address>`.
    /// `None` keeps it on this PC only.
    pub share_address: Option<std::net::Ipv4Addr>,
    /// The Frosty Mod Manager folder the player picked, so the game's Mods
    /// section can read the mod files in its `Mods\NFS16`. Only read.
    pub frosty_dir: Option<PathBuf>,
    /// The Frosty mod pack the game starts with (a folder in the game's
    /// ModData, picked on the Mods section); `None` plays without mods.
    /// Passed as `--mod-pack` to sessions that start the game here.
    pub mod_pack: Option<String>,
}

/// This PC's IPv4 address on its network: the source a UDP socket would
/// use toward a documentation address (connecting one sends nothing).
pub fn this_pc_address() -> Option<std::net::Ipv4Addr> {
    let socket = std::net::UdpSocket::bind(("0.0.0.0", 0)).ok()?;
    socket.connect(("192.0.2.1", 9)).ok()?;
    match socket.local_addr().ok()?.ip() {
        std::net::IpAddr::V4(ip) if !ip.is_loopback() && !ip.is_unspecified() => Some(ip),
        _ => None,
    }
}

/// Let your other PCs use this PC's server, or keep it on this PC only.
/// Takes effect when the server next starts; refused while it runs.
#[tauri::command]
pub fn set_sharing(
    app: AppHandle,
    state: State<'_, super::AppState>,
    enabled: bool,
) -> Result<Settings, String> {
    if state.window_session_runs() {
        return Err("Stop your server first; sharing changes when it starts.".into());
    }
    let share_address = if enabled {
        Some(this_pc_address().ok_or("This PC has no network address to share on.")?)
    } else {
        None
    };
    let mut current = state
        .settings
        .lock()
        .map_err(|_| "settings state poisoned")?;
    let next = Settings {
        share_address,
        ..current.clone()
    };
    write(&app, &next)?;
    *current = next;
    Ok(current.clone())
}

/// The API address and token the launcher gives its own server.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LocalApi {
    pub port: u16,
    /// 64 lowercase hexadecimal characters from the system's random source.
    pub token: String,
}

impl LocalApi {
    /// A free loopback port and a new token.
    pub fn new() -> Result<Self, String> {
        let port = std::net::TcpListener::bind(("127.0.0.1", 0))
            .and_then(|listener| listener.local_addr())
            .map_err(|e| format!("No free port for your server's API: {e}"))?
            .port();
        let mut bytes = [0u8; 32];
        getrandom::getrandom(&mut bytes)
            .map_err(|e| format!("No random source for your server's token: {e}"))?;
        Ok(Self {
            port,
            token: bytes.iter().map(|b| format!("{b:02x}")).collect(),
        })
    }
}

/// This PC's own server's API, created and saved on first use.
pub fn ensure_local_api(app: &AppHandle, state: &super::AppState) -> Result<LocalApi, String> {
    let mut current = state
        .settings
        .lock()
        .map_err(|_| "settings state poisoned")?;
    if let Some(api) = &current.local_api {
        return Ok(api.clone());
    }
    let api = LocalApi::new()?;
    let next = Settings {
        local_api: Some(api.clone()),
        ..current.clone()
    };
    write(app, &next)?;
    *current = next;
    Ok(api)
}

/// A server on another PC: what its `api --json` prints there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RemoteServer {
    /// `http://<IPv4 address>:<port>`, started there with `serve
    /// --server-only --api --listen <address> --api-port <port>`.
    pub url: String,
    /// Its API token: 64 lowercase hexadecimal characters.
    pub token: String,
}

/// Read this game's settings; a missing or unreadable slice yields
/// defaults. The game was the launcher's only one before games had modules,
/// so an older file's top-level settings are its own.
pub fn load(app: &AppHandle) -> Result<Settings, Box<dyn std::error::Error>> {
    let profile = crate::profiles::for_game(app, super::ID)?;
    Ok(Settings {
        data_dir: Some(profile.data_directory.clone()),
        ..profile.load_settings(true)
    })
}

/// An earlier launcher kept the Discord opt-in in this game's settings; the
/// launcher's own switch holds it now. Moved once: the game's copy is
/// dropped as it moves, so a later choice is never overturned by it.
pub(crate) fn move_discord_consent(app: &AppHandle, settings: &Settings) {
    if !settings.discord_presence {
        return;
    }
    let Ok(store) = crate::settings::store(app) else {
        return;
    };
    let mut launcher = store.launcher();
    if !launcher.discord {
        launcher.discord = true;
        match store.save_launcher(launcher) {
            Ok(saved) => crate::presence::presences(app).consent(saved.discord),
            Err(_) => return,
        }
    }
    // Saved without the flag, which is never written.
    let _ = write(app, settings);
}

/// Save this game's settings as its slice of the launcher's settings file.
pub(crate) fn write(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    crate::profiles::for_game(app, super::ID)?.save_settings(&Settings {
        data_dir: None,
        ..settings.clone()
    })
}

#[tauri::command]
pub fn get_settings(state: State<'_, super::AppState>) -> Settings {
    state.settings()
}

#[tauri::command]
pub fn save_settings(
    app: AppHandle,
    state: State<'_, super::AppState>,
    settings: Settings,
) -> Result<Settings, String> {
    let mut current = state
        .settings
        .lock()
        .map_err(|_| "settings state poisoned")?;
    // The window never chooses this PC's API; keep the launcher's own.
    let stored = Settings {
        data_dir: current.data_dir.clone(),
        local_api: current.local_api.clone(),
        ..settings
    };
    write(&app, &stored)?;
    *current = stored;
    let saved = current.clone();
    state.presence.configure(&saved);
    Ok(saved)
}

/// Use the server on another PC at `server` (checked first: its API must
/// answer with that token), or this PC's own server again with `None`.
/// Refused while this window's own session runs.
#[tauri::command]
pub async fn set_server(
    app: AppHandle,
    state: State<'_, super::AppState>,
    server: Option<RemoteServer>,
) -> Result<Settings, String> {
    if state.window_session_runs() {
        return Err("Stop your server on this PC first.".into());
    }
    if let Some(remote) = &server {
        let endpoint = super::connection::Endpoint::remote(remote)?;
        let info =
            tauri::async_runtime::spawn_blocking(move || endpoint.request("GET", "/v1/info"))
                .await
                .map_err(|e| e.to_string())??;
        if info.status != 200 {
            return Err(info.message());
        }
    }
    write_server(&app, &state, server)
}

/// Save which server the window reaches (`None`: this PC's own) and follow
/// it from now on, without checking it; the Server screen checks first.
pub fn write_server(
    app: &AppHandle,
    state: &super::AppState,
    server: Option<RemoteServer>,
) -> Result<Settings, String> {
    let saved = {
        let mut current = state
            .settings
            .lock()
            .map_err(|_| "settings state poisoned")?;
        let next = Settings {
            server,
            ..current.clone()
        };
        write(app, &next)?;
        *current = next;
        current.clone()
    };
    // Follow the chosen server from now on.
    if let Ok(mut connection) = state.connection.lock() {
        *connection = None;
    }
    Ok(saved)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_round_trip_through_the_launchers_file_and_tolerate_missing_or_broken_ones() {
        let dir =
            std::env::temp_dir().join(format!("afterhours-gui-settings-{}", std::process::id()));
        let path = dir.join("nested").join("settings.json");
        let open = || crate::settings::Store::open(path.clone(), "crew.afterhours.launcher");
        let read = || open().game::<Settings>(super::super::ID, true);
        assert_eq!(read(), Settings::default());
        let settings = Settings {
            game_dir: Some(PathBuf::from("F:\\EA Games\\Need for Speed")),
            data_dir: None,

            first_run_done: true,
            discord_presence: false,
            last_server_tag: Some("v0.3.0".into()),
            server: Some(RemoteServer {
                url: "http://192.168.1.20:61000".into(),
                token: "a".repeat(64),
            }),
            local_api: Some(LocalApi::new().unwrap()),
            share_address: Some([192, 168, 1, 20].into()),
            frosty_dir: Some(PathBuf::from("C:/Frosty Mod Manager")),
            mod_pack: Some("Night Drive".into()),
        };
        open().save_game(super::super::ID, &settings).unwrap();
        assert_eq!(read(), settings);
        // Files from before game modules kept these settings at the top, and
        // ones from before this setting use this PC's own server.
        std::fs::write(&path, br#"{"first_run_done": true, "launches": 3}"#).unwrap();
        assert!(read().first_run_done);
        assert_eq!(read().server, None);
        assert!(!read().discord_presence);
        // An earlier opt-in is read, to be moved, and never written again.
        std::fs::write(
            &path,
            br#"{"games": {"nfs16": {"discord_presence": true}}}"#,
        )
        .unwrap();
        let earlier = read();
        assert!(earlier.discord_presence);
        open().save_game(super::super::ID, &earlier).unwrap();
        assert!(!read().discord_presence);
        assert_eq!(read().local_api, None);
        assert_eq!(read().share_address, None);
        let a = LocalApi::new().unwrap();
        let b = LocalApi::new().unwrap();
        assert!(a.port != 0 && a.token.len() == 64 && a.token != b.token);
        assert!(
            a.token
                .bytes()
                .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
        );
        std::fs::write(&path, b"{ not json").unwrap();
        assert_eq!(read(), Settings::default());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn partial_files_fill_in_defaults() {
        let parsed: Settings = serde_json::from_str(r#"{"player_name":"Nova"}"#).unwrap();
        assert!(
            serde_json::to_value(&parsed)
                .unwrap()
                .get("player_name")
                .is_none()
        );
        assert!(!parsed.first_run_done && parsed.game_dir.is_none());
    }
}
