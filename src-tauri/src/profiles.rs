// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Local launcher identities. Game plugins bind to a profile at startup.
//! The first identity inherits the existing installation. Later ones get
//! their own game settings and data. Component installations stay shared.

pub mod saves;

use crate::settings::{self, Store};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
pub struct Profiles {
    revision: u32,
    active: Option<u32>,
    people: Vec<LauncherProfile>,
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
pub struct LauncherProfile {
    pub id: u32,
    pub name: String,
    pub picture: String,
    /// A locally imported, square PNG thumbnail. Older profiles use their palette portrait.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image: Option<String>,
}

impl Profiles {
    fn read(path: &Path) -> Result<Self, String> {
        match std::fs::read(path) {
            Ok(bytes) => {
                serde_json::from_slice(&bytes).map_err(|e| format!("Cannot read profiles: {e}"))
            }
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(Self::default()),
            Err(e) => Err(format!("Cannot open profiles: {e}")),
        }
    }

    fn session_id(&self) -> u32 {
        self.active.unwrap_or(self.revision.saturating_add(1))
    }

    fn save(&self, path: &Path, previous: u32) -> Result<(), String> {
        let home = path.parent().ok_or("Missing launcher folder")?;
        std::fs::create_dir_all(home).map_err(|e| e.to_string())?;
        let lock = std::fs::OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .open(path.with_extension("lock"))
            .map_err(|e| e.to_string())?;
        lock.lock().map_err(|e| e.to_string())?;
        let old = Self::read(path)?;
        if previous != old.revision || previous.checked_add(1) != Some(self.revision) {
            return Err(
                "The profiles changed in another window. Reopen the launcher to continue.".into(),
            );
        }
        let mut ids = std::collections::BTreeSet::new();
        for p in &self.people {
            if p.name.trim().is_empty()
                || p.name.chars().count() > 32
                || p.image.as_ref().is_some_and(|image| {
                    image.len() > 384 * 1024
                        || !image.starts_with("data:image/png;base64,iVBORw0KGgo")
                })
                || p.id == 0
                || !ids.insert(p.id)
                || (p.id != self.revision && !old.people.iter().any(|old| old.id == p.id))
                || !matches!(
                    p.picture.as_str(),
                    "style" | "speed" | "build" | "crew" | "outlaw" | "peach"
                )
            {
                return Err("Invalid profile.".into());
            }
        }
        if self.active.is_some_and(|id| !ids.contains(&id))
            || self.active.is_none() != ids.is_empty()
        {
            return Err("Choose an existing profile.".into());
        }
        let mut file = tempfile::NamedTempFile::new_in(home).map_err(|e| e.to_string())?;
        serde_json::to_writer_pretty(&mut file, self).map_err(|e| e.to_string())?;
        file.flush().map_err(|e| e.to_string())?;
        file.persist(path).map_err(|e| e.to_string())?;
        Ok(())
    }
}

struct Session {
    path: PathBuf,
    id: u32,
    root: PathBuf,
    game_store: Option<Store>,
}

fn session(app: &AppHandle) -> Result<&Session, String> {
    if app.try_state::<Session>().is_none() {
        let home = app.path().app_config_dir().map_err(|e| e.to_string())?;
        let path = home.join("profiles.json");
        let id = Profiles::read(&path)?.session_id();
        app.manage(Session::open(path, id, &app.config().identifier));
    }
    Ok(app.state::<Session>().inner())
}

pub(crate) fn profile_root(home: &Path, id: u32) -> PathBuf {
    if id == 1 {
        home.to_owned()
    } else {
        home.join("profiles").join(id.to_string())
    }
}

pub(crate) fn game_data(home: &Path, id: u32, game: &str) -> PathBuf {
    profile_root(home, id).join("games").join(game).join("data")
}

impl Session {
    fn open(path: PathBuf, id: u32, identifier: &str) -> Self {
        let home = path.parent().expect("profiles manifest has a parent");
        let root = profile_root(home, id);
        let game_store = (id != 1).then(|| Store::open(root.join("settings.json"), identifier));
        Self {
            path,
            id,
            root,
            game_store,
        }
    }

    fn game<'a>(&'a self, id: &'static str, store: &'a Store) -> GameProfile<'a> {
        GameProfile {
            game: id,
            directory: self.root.join("games").join(id),
            data_directory: game_data(self.path.parent().unwrap(), self.id, id),
            inherits_installation: self.id == 1,
            store: self.game_store.as_ref().unwrap_or(store),
        }
    }
}

/// The identity bound to this process, including subsequent display edits.
/// During onboarding there is no identity yet. Never return another window's selection.
pub fn active(app: &AppHandle) -> Result<Option<LauncherProfile>, String> {
    let bound = session(app)?;
    Ok(Profiles::read(&bound.path)?
        .people
        .into_iter()
        .find(|p| p.id == bound.id))
}

/// A game's projection of the launcher identity and its own saved choices.
/// Implement this on the game's settings or other game-owned context.
pub trait GameProfileAdapter {
    type Player;

    fn adapt_profile(&self, profile: Option<&LauncherProfile>) -> Self::Player;

    /// Read at the point of use: onboarding or an edit may have happened since
    /// plugin startup. A running process stays bound to its original profile ID.
    fn active_player(&self, app: &AppHandle) -> Result<Self::Player, String> {
        Ok(self.adapt_profile(active(app)?.as_ref()))
    }
}

/// A registered game's storage for the profile bound to this launcher process.
/// Pass the module's own compile-time game ID. Switching profiles reopens the
/// process so outstanding work always finishes against its original storage.
pub fn for_game<'a>(app: &'a AppHandle, id: &'static str) -> Result<GameProfile<'a>, String> {
    Ok(session(app)?.game(id, settings::store(app)?.inner()))
}

pub struct GameProfile<'a> {
    game: &'static str,
    store: &'a Store,
    /// For saves, logs and other local files owned by this profile and game.
    pub directory: PathBuf,
    /// Persistent local data supplied to the game on every launch.
    pub data_directory: PathBuf,
    /// Only the first profile may migrate settings or saves from before profiles existed.
    pub inherits_installation: bool,
}

impl GameProfile<'_> {
    /// Set legacy only for a module that historically owned top-level settings.
    pub fn load_settings<T: DeserializeOwned + Default>(&self, legacy: bool) -> T {
        self.store
            .game(self.game, legacy && self.inherits_installation)
    }

    pub fn save_settings<T: Serialize>(&self, value: &T) -> Result<(), String> {
        self.store.save_game(self.game, value)
    }
}

#[tauri::command]
pub fn launcher_profiles(app: AppHandle) -> Result<Profiles, String> {
    let bound = session(&app)?;
    let profiles = Profiles::read(&bound.path)?;
    if profiles.session_id() != bound.id {
        return Err("The active profile changed. Reopen the launcher to use it.".into());
    }
    Ok(profiles)
}

#[tauri::command]
pub fn save_launcher_profiles(
    app: AppHandle,
    profiles: Profiles,
    previous: u32,
) -> Result<bool, String> {
    let bound = session(&app)?;
    profiles.save(&bound.path, previous)?;
    Ok(profiles.session_id() != bound.id)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn person(id: u32) -> LauncherProfile {
        LauncherProfile {
            id,
            name: "Player".into(),
            picture: "crew".into(),
            image: None,
        }
    }

    // Spec: GUI-PRO-003 (partly: the imported thumbnail persists in the registry)
    // Spec: GUI-PRO-008 (partly: clearing the image persists the preset choice)
    #[test]
    fn old_portraits_and_custom_thumbnails_round_trip() {
        let home = tempfile::tempdir().unwrap();
        let path = home.path().join("profiles.json");
        std::fs::write(
            &path,
            r#"{"revision":1,"active":1,"people":[{"id":1,"name":"Player","picture":"crew"}]}"#,
        )
        .unwrap();
        let mut registry = Profiles::read(&path).unwrap();
        assert_eq!(registry.people[0].image, None);
        registry.revision += 1;
        registry.people[0].image = Some("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=".into());
        registry.save(&path, 1).unwrap();
        assert_eq!(Profiles::read(&path).unwrap(), registry);
        registry.revision += 1;
        registry.people[0].image = Some("file:///original.png".into());
        assert!(registry.save(&path, 2).is_err());
        registry.people[0].image = None;
        registry.save(&path, 2).unwrap();
        assert_eq!(Profiles::read(&path).unwrap().people[0].image, None);
    }

    // Spec: GUI-PRO-002 (partly: the native settings and storage for each game and identity)
    #[test]
    fn game_settings_and_directories_are_scoped_by_both_game_and_profile() {
        let tmp = tempfile::tempdir().unwrap();
        let global = Store::open(tmp.path().join("settings.json"), "test");
        global.save_game("racing", &"existing career").unwrap();
        let open = |id| Session::open(tmp.path().join("profiles.json"), id, "test");
        let primary = open(1);
        let inherited = primary.game("racing", &global);
        assert!(inherited.inherits_installation);
        assert_eq!(inherited.load_settings::<String>(false), "existing career");
        let second = open(2);
        let racing = second.game("racing", &global);
        let sports = second.game("sports", &global);
        assert!(!racing.inherits_installation);
        assert_ne!(inherited.directory, racing.directory);
        assert_ne!(racing.directory, sports.directory);
        assert_eq!(racing.load_settings::<String>(true), "");
        racing.save_settings(&"new career").unwrap();
        sports.save_settings(&"new season").unwrap();
        let reloaded = open(2);
        assert_eq!(
            reloaded
                .game("racing", &global)
                .load_settings::<String>(false),
            "new career"
        );
        assert_eq!(
            reloaded
                .game("sports", &global)
                .load_settings::<String>(false),
            "new season"
        );
        assert_eq!(inherited.load_settings::<String>(false), "existing career");
    }

    // Spec: GUI-PRO-010 (partly: the native registry retires the removed ID)
    // Spec: GUI-PRO-014 (partly: a stale registry revision is refused)
    #[test]
    fn first_profile_inherits_and_removed_ids_never_get_another_players_save() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("profiles.json");
        assert_eq!(Profiles::read(&path).unwrap().session_id(), 1);
        let first = Profiles {
            revision: 1,
            active: Some(1),
            people: vec![person(1)],
        };
        first.save(&path, 0).unwrap();
        let empty = Profiles {
            revision: 2,
            ..Profiles::default()
        };
        empty.save(&path, 1).unwrap();
        assert_eq!(empty.session_id(), 3);
        assert!(first.save(&path, 0).is_err());
        assert!(
            Profiles {
                revision: 3,
                ..first
            }
            .save(&path, 2)
            .is_err()
        );
        assert_eq!(Profiles::read(&path).unwrap(), empty);
        std::fs::write(&path, "{").unwrap();
        assert!(Profiles::read(&path).is_err());
    }
}
