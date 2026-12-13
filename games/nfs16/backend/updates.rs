// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What the launcher's updater needs from this game: whether a session might
//! be running, a copy of the saves before the bundled server changes, and
//! what Settings → About shows of the server.
//!
//! The session supervisor outlives the window, so "is a session running" is
//! asked of the server (`status --json`) and read from the data directory's
//! records, not only from this window.

use super::{cli, data, server};
use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State};

/// `status --json` as the server answered it.
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum StatusProbe {
    /// The state it reported, `none` when no session was ever started.
    Ok {
        state: String,
    },
    Error {
        message: String,
    },
}

#[derive(Debug, Clone, Serialize)]
pub struct Activity {
    pub cli: StatusProbe,
    pub recorded: data::Recorded,
    /// This window started a session whose front-end is still running.
    pub window_session: bool,
}

fn window_session(state: &State<'_, super::AppState>) -> bool {
    state
        .session
        .lock()
        .ok()
        .and_then(|mut guard| guard.as_mut().map(cli::RunningSession::is_running))
        .unwrap_or(false)
}

/// The session state in `status --json`: `none` when there is no session.
/// v0.3.0 prints `{"state":"none"}` or the status itself; contract v1
/// prints `{"version":1,"session":<status or null>}`.
pub fn session_state(value: &serde_json::Value) -> Option<&str> {
    match value.get("session") {
        Some(serde_json::Value::Null) => Some("none"),
        Some(session) => session["state"].as_str(),
        None => value["state"].as_str(),
    }
}

fn probe(settings: &super::settings::Settings) -> StatusProbe {
    match cli::status(settings) {
        Ok(cli::CliResult::Ok { value }) => match session_state(&value) {
            Some(state) => StatusProbe::Ok {
                state: state.to_owned(),
            },
            None => StatusProbe::Error {
                message: "status --json printed no state.".into(),
            },
        },
        Ok(cli::CliResult::Error { message, .. }) => StatusProbe::Error { message },
        Err(message) => StatusProbe::Error { message },
    }
}

#[tauri::command]
pub async fn session_activity(state: State<'_, super::AppState>) -> Result<Activity, String> {
    let settings = state.settings();
    let window_session = window_session(&state);
    let (cli, recorded) = tauri::async_runtime::spawn_blocking(move || {
        let recorded = match data::data_dir(&settings) {
            Some(dir) => data::recorded_session(&dir),
            None => data::Recorded::None,
        };
        (probe(&settings), recorded)
    })
    .await
    .map_err(|e| e.to_string())?;
    Ok(Activity {
        cli,
        recorded,
        window_session,
    })
}

/// Copy the saves aside before an update that changes the bundled server.
/// Refuses while a session runs, whatever the window decided.
#[tauri::command]
pub async fn backup_saves(
    state: State<'_, super::AppState>,
    from: String,
    to: String,
) -> Result<data::BackupReport, String> {
    if window_session(&state) {
        return Err("A session is running. Saves are copied once it has stopped.".into());
    }
    let settings = state.settings();
    tauri::async_runtime::spawn_blocking(move || {
        if let StatusProbe::Ok { state } = probe(&settings)
            && data::is_live_state(&state)
        {
            return Err("A session is running. Saves are copied once it has stopped.".into());
        }
        let dir = data::data_dir(&settings).ok_or("No data folder is known on this system.")?;
        data::backup_saves(&dir, &from, &to, std::time::SystemTime::now())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// What this game's backend knows about its server and folders on this PC.
#[derive(Debug, Clone, Serialize)]
pub struct GameInfo {
    pub server: server::ServerInfo,
    pub data_dir: Option<PathBuf>,
}

#[tauri::command]
pub async fn info(app: AppHandle) -> Result<GameInfo, String> {
    let state = app.state::<super::AppState>();
    let settings = state.settings();
    let (server, data_dir) =
        tauri::async_runtime::spawn_blocking(move || (server::info(), data::data_dir(&settings)))
            .await
            .map_err(|e| e.to_string())?;
    Ok(GameInfo { server, data_dir })
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_session_state_is_read_from_either_status_shape() {
        use serde_json::json;
        let state = |v: serde_json::Value| super::session_state(&v).map(str::to_owned);
        // v0.3.0
        assert_eq!(state(json!({"state": "none"})).as_deref(), Some("none"));
        assert_eq!(
            state(json!({"version": 1, "id": "a", "state": "ready"})).as_deref(),
            Some("ready")
        );
        // Contract v1
        assert_eq!(
            state(json!({"version": 1, "session": null})).as_deref(),
            Some("none")
        );
        assert_eq!(
            state(json!({"version": 1, "session": {"state": "stopping"}})).as_deref(),
            Some("stopping")
        );
        assert_eq!(state(json!({"version": 1})), None);
    }
}
