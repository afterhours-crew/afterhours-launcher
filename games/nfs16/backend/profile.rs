// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use super::settings::Settings;
use crate::profiles::{GameProfileAdapter, LauncherProfile};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde::Serialize;
use std::{
    fs,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};
use tauri::AppHandle;

#[derive(Serialize)]
pub struct Driver {
    pub name: String,
    pub avatar: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image: Option<String>,
}

/// The driver field holds 16 UTF-16 units. Fresh accounts accept up to
/// 32 UTF-8 bytes and reject control characters. Keep whole characters.
fn suggested_name(name: &str) -> String {
    let mut result = String::new();
    let mut units = 0;
    for c in name.trim().chars().filter(|c| !c.is_control()) {
        units += c.len_utf16();
        if units > 16 || result.len() + c.len_utf8() > 32 {
            break;
        }
        result.push(c);
    }
    result.trim().to_owned()
}

impl GameProfileAdapter for Settings {
    type Player = Driver;

    fn adapt_profile(&self, profile: Option<&LauncherProfile>) -> Driver {
        let name = profile
            .map(|p| suggested_name(&p.name))
            .filter(|n| !n.is_empty());
        Driver {
            name: name.unwrap_or_else(|| "Driver".into()),
            image: profile
                .filter(|_| self.server.is_none())
                .and_then(|p| p.image.clone()),
            avatar: profile
                .map(|p| p.picture.clone())
                .unwrap_or_else(|| "style".into()),
        }
    }
}

/// Import only the recorded legacy selection. An existing assignment is
/// always checked by ID, even when other SQLite files share the directory.
pub fn save_target(
    app: &AppHandle,
    settings: &Settings,
    provision: bool,
) -> Result<Option<crate::profiles::saves::SaveTarget>, String> {
    let directory = super::data::data_dir(settings).ok_or("Missing game data folder.")?;
    crate::profiles::saves::resolve(app, super::ID, &directory, provision, |assigned| {
        let accounts = directory.join("artifacts/account");
        let exists = |id: &str| match accounts.join(format!("{id}.sqlite")).symlink_metadata() {
            Ok(meta) if meta.is_file() && !super::reads::linked(&meta) => Ok(true),
            Ok(_) => Err("The career database is not an ordinary file.".to_owned()),
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(false),
            Err(e) => Err(e.to_string()),
        };
        if let Some(id) = assigned {
            return if exists(id)? {
                Ok(Some(id.to_owned()))
            } else {
                Ok(None)
            };
        }
        match fs::read(directory.join("account.json")) {
            Ok(bytes) => {
                let record: serde_json::Value =
                    serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
                let id = record["local_account"]
                    .as_str()
                    .filter(|id| super::reads::is_session_id(id))
                    .filter(|_| record["version"] == 1)
                    .ok_or("The saved NFS account record is invalid.")?;
                if exists(id)? {
                    return Ok(Some(id.to_owned()));
                }
                return Err(
                    "The recorded NFS career is missing. Check the original save folder.".into(),
                );
            }
            Err(e) if e.kind() == ErrorKind::NotFound => (),
            Err(e) => return Err(e.to_string()),
        }
        if accounts.try_exists().map_err(|e| e.to_string())? {
            return Err("NFS career files need recovery. Check the original save folder.".into());
        }
        Ok(None)
    })
}

pub fn saved_account(app: &AppHandle, settings: &Settings) -> Result<String, String> {
    save_target(app, settings, false)?
        .filter(|s| s.initialized)
        .map(|s| s.id)
        .ok_or_else(|| "This profile has not started an NFS career yet.".into())
}

impl Driver {
    /// Reuse this profile's resource path so an already hosting local server
    /// sees the current selection on the next game connection.
    pub fn sync_portrait(&self, app: &AppHandle) -> Result<PathBuf, String> {
        let path = crate::profiles::for_game(app, super::ID)?
            .directory
            .join("driver-avatar.png");
        let image = self.image.as_deref();
        write_portrait(&path, image)?;
        let name_path = path.with_file_name("driver-name.txt");
        let parent = name_path.parent().ok_or("Missing driver directory.")?;
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        let mut file = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
        file.write_all(self.name.as_bytes())
            .map_err(|e| e.to_string())?;
        file.persist(name_path).map_err(|e| e.to_string())?;
        Ok(path)
    }
}

fn write_portrait(path: &Path, image: Option<&str>) -> Result<(), String> {
    let Some(image) = image else {
        return match fs::remove_file(path) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
            Err(error) => Err(format!("Could not clear the driver picture: {error}")),
        };
    };
    let png = image
        .strip_prefix("data:image/png;base64,")
        .filter(|data| data.len() <= 384 * 1024)
        .and_then(|data| STANDARD.decode(data).ok())
        .filter(|png| {
            png.starts_with(
                b"\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR\x00\x00\x01\x00\x00\x00\x01\x00",
            ) && png.ends_with(b"\0\0\0\0IEND\xae\x42\x60\x82")
        })
        .ok_or("Could not read the profile's square PNG. Choose the picture again.")?;
    let dir = path.parent().ok_or("Missing driver picture folder")?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let mut file = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?;
    file.write_all(&png).map_err(|e| e.to_string())?;
    file.persist(path).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::settings::RemoteServer;
    use super::*;

    // A constructed 256px monochrome PNG in the launcher's import format.
    const PHOTO: &str = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAEAAQAAAAB0CZXLAAAAH0lEQVR42u3BAQ0AAADCoPdPbQ43oAAAAAAAAAAAvg0hAAABYOSdlwAAAABJRU5ErkJggg==";

    // Spec: GUI-PRO-013
    #[test]
    fn game_projects_fresh_and_existing_driver_defaults_at_read_time() {
        let mut settings = Settings::default();
        let fallback = settings.adapt_profile(None);
        assert_eq!(
            (
                fallback.name.as_str(),
                fallback.avatar.as_str(),
                fallback.image
            ),
            ("Driver", "style", None)
        );
        let mut person = LauncherProfile {
            id: 8,
            name: "  Nova  ".into(),
            picture: "crew".into(),
            image: Some(PHOTO.into()),
        };
        let driver = settings.adapt_profile(Some(&person));
        assert_eq!(
            (
                driver.name.as_str(),
                driver.avatar.as_str(),
                driver.image.as_deref()
            ),
            ("Nova", "crew", Some(PHOTO))
        );
        person.name = "Renamed".into();
        assert_eq!(settings.adapt_profile(Some(&person)).name, "Renamed");

        let driver = settings.adapt_profile(Some(&person));
        assert_eq!(
            (
                driver.name.as_str(),
                driver.avatar.as_str(),
                driver.image.as_deref()
            ),
            ("Renamed", "crew", Some(PHOTO))
        );
        settings.server = Some(RemoteServer {
            url: "http://192.0.2.1:8000".into(),
            token: String::new(),
        });
        assert!(settings.adapt_profile(Some(&person)).image.is_none());
    }

    #[test]
    fn driver_names_fit_the_game_field_and_the_account_command() {
        assert_eq!(suggested_name("-Night\n Driver"), "-Night Driver");
        assert_eq!(suggested_name(&"a".repeat(17)), "a".repeat(16));
        assert_eq!(suggested_name(&"界".repeat(11)), "界".repeat(10));
        assert_eq!(suggested_name(&"🌙".repeat(9)), "🌙".repeat(8));
        let settings = Settings {
            game_dir: Some("game".into()),
            ..Default::default()
        };
        assert!(
            super::super::cli::session_args(&settings, "start", Some("-Night Driver"))
                .unwrap()
                .contains(&"--player-name=-Night Driver".into())
        );
    }

    // Spec: GUI-PRO-015
    #[test]
    fn portrait_file_is_replaceable_and_clearing_it_only_affects_this_profile() {
        let dir = tempfile::tempdir().unwrap();
        let one = dir.path().join("one/driver-avatar.png");
        let two = dir.path().join("two/driver-avatar.png");
        write_portrait(&one, None).unwrap();
        assert!(!one.parent().unwrap().exists());
        for path in [&one, &two] {
            write_portrait(path, Some(PHOTO)).unwrap();
        }
        let png = STANDARD.decode(PHOTO.split_once(',').unwrap().1).unwrap();
        assert_eq!(fs::read(&one).unwrap(), png);
        assert!(write_portrait(&one, Some("data:image/png;base64,bm90LWFuLWltYWdl")).is_err());
        assert_eq!(fs::read(&one).unwrap(), png);
        write_portrait(&one, Some(PHOTO)).unwrap();
        write_portrait(&one, None).unwrap();
        assert!(!one.exists());
        assert_eq!(fs::read(two).unwrap(), png);
    }
}
