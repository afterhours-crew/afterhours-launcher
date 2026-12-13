//! One durable local save assignment per launcher identity and registered game.
use super::{active, session};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};
use tauri::AppHandle;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SaveTarget {
    pub id: String,
    pub directory: PathBuf,
    pub initialized: bool,
}

#[derive(Serialize, Deserialize)]
struct Assignment {
    profile: u32,
    game: String,
    target: SaveTarget,
}

/// The game can adopt its legacy selection and confirm creation of a reserved
/// save. Its identifiers and on-disk format are opaque to the launcher.
pub fn resolve(
    app: &AppHandle,
    game: &'static str,
    provision: bool,
    inspect: impl FnOnce(&Path, Option<&str>) -> Result<Option<String>, String>,
) -> Result<Option<SaveTarget>, String> {
    let identity = active(app)?.ok_or("Choose a launcher profile first.")?;
    let registry = session(app)?.path.with_file_name("game-saves.json");
    let directory = super::for_game(app, game)?.data_directory;
    resolve_at(&registry, identity.id, game, &directory, provision, |id| {
        inspect(&directory, id)
    })
}

fn resolved_path(path: &Path) -> Result<PathBuf, String> {
    match path.canonicalize() {
        Ok(full) => Ok(full),
        Err(e) if e.kind() == ErrorKind::NotFound && path.is_absolute() => {
            let parent = path.parent().ok_or("Save folder has no parent.")?;
            Ok(resolved_path(parent)?.join(path.file_name().ok_or("Invalid save folder.")?))
        }
        Err(e) => Err(e.to_string()),
    }
}

/// Convert the 0.6.4 registry in staging, including inactive profiles.
pub(crate) fn import(
    stage: &Path,
    homes: &[PathBuf],
    identifier: &str,
    games: &[&dyn crate::home::GameStorageAdapter],
) -> Result<(), String> {
    use crate::home::LegacyProfile;
    let registry = stage.join("game-saves.json");
    let mut entries: Vec<Assignment> = match fs::read(&registry) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|e| e.to_string())?,
        Err(e) if e.kind() == ErrorKind::NotFound => Vec::new(),
        Err(e) => return Err(e.to_string()),
    };
    let mut ids = std::collections::BTreeSet::from([1]);
    ids.extend(
        super::Profiles::read(&stage.join("profiles.json"))?
            .people
            .iter()
            .map(|p| p.id),
    );
    ids.extend(entries.iter().map(|e| e.profile));
    let profiles = stage.join("profiles");
    if profiles.is_dir() {
        for entry in fs::read_dir(profiles).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            if let Some(id) = entry
                .file_name()
                .to_str()
                .and_then(|n| n.parse::<u32>().ok())
            {
                ids.insert(id);
            }
        }
    }
    for id in ids {
        let settings = super::profile_root(stage, id).join("settings.json");
        for adapter in games {
            let assigned = entries
                .iter_mut()
                .find(|e| e.profile == id && e.game == adapter.id());
            let destination = super::game_data(stage, id, adapter.id());
            adapter.import(
                &LegacyProfile {
                    id,
                    identifier,
                    homes,
                    settings: &settings,
                    assigned: assigned.as_ref().map(|a| &a.target),
                },
                &destination,
            )?;
            if let Some(assignment) = assigned {
                assignment.target.directory = destination
                    .strip_prefix(stage)
                    .map_err(|e| e.to_string())?
                    .to_owned();
            }
        }
    }
    if !entries.is_empty() {
        fs::write(
            registry,
            serde_json::to_vec(&entries).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn resolve_at(
    file: &Path,
    profile: u32,
    game: &str,
    directory: &Path,
    provision: bool,
    inspect: impl FnOnce(Option<&str>) -> Result<Option<String>, String>,
) -> Result<Option<SaveTarget>, String> {
    let directory = resolved_path(directory)?;
    let home = resolved_path(file.parent().ok_or("Missing registry folder.")?)?;
    let relative = directory
        .strip_prefix(&home)
        .map_err(|_| "The save folder must be inside this launcher.")?
        .to_owned();
    let lock = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(file.with_extension("lock"))
        .map_err(|e| e.to_string())?;
    lock.lock().map_err(|e| e.to_string())?;
    let mut entries: Vec<Assignment> = match fs::read(file) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|e| e.to_string())?,
        Err(e) if e.kind() == ErrorKind::NotFound => Vec::new(),
        Err(e) => return Err(e.to_string()),
    };
    let assigned = entries
        .iter()
        .find(|e| e.profile == profile && e.game == game);
    if assigned.is_some_and(|e| e.target.directory != relative) {
        return Err("The assigned save is in another folder. Open its original location.".into());
    }
    if entries
        .iter()
        .any(|e| e.target.directory == relative && (e.profile != profile || e.game != game))
    {
        return Err("This save folder belongs to another profile or game.".into());
    }
    let previous = assigned.map(|e| &e.target);
    let observed = inspect(previous.map(|s| s.id.as_str()))?;
    if let Some(target) = previous {
        if observed.as_ref().is_some_and(|id| id != &target.id)
            || target.initialized && observed.is_none()
        {
            return Err(
                "The assigned save is missing or has changed. Check its original folder.".into(),
            );
        }
        if target.initialized || observed.is_none() {
            return Ok(Some(SaveTarget {
                directory,
                ..target.clone()
            }));
        }
    } else if observed.is_none() && !provision {
        return Ok(None);
    }
    if observed.as_ref().is_some_and(|id| {
        entries
            .iter()
            .any(|e| e.game == game && e.profile != profile && &e.target.id == id)
    }) {
        return Err("This save already belongs to another launcher profile.".into());
    }
    let initialized = observed.is_some();
    let id = match observed {
        Some(id) => id,
        None => {
            let mut random = [0u8; 16];
            getrandom::getrandom(&mut random).map_err(|e| e.to_string())?;
            random.iter().map(|b| format!("{b:02x}")).collect()
        }
    };
    let target = SaveTarget {
        id,
        directory,
        initialized,
    };
    entries.retain(|e| !(e.game == game && e.profile == profile));
    entries.push(Assignment {
        profile,
        game: game.to_owned(),
        target: SaveTarget {
            directory: relative,
            ..target.clone()
        },
    });
    let mut temp =
        tempfile::NamedTempFile::new_in(file.parent().ok_or("Missing registry folder.")?)
            .map_err(|e| e.to_string())?;
    serde_json::to_writer(&mut temp, &entries).map_err(|e| e.to_string())?;
    temp.flush()
        .and_then(|_| temp.as_file().sync_all())
        .map_err(|e| e.to_string())?;
    temp.persist(file).map_err(|e| e.to_string())?;
    Ok(Some(target))
}

#[cfg(test)]
mod tests {
    use super::*;
    // Spec: GUI-DIR-004
    #[test]
    fn a_relocated_registry_resolves_the_same_id_in_its_new_directory() {
        let tmp = tempfile::tempdir().unwrap();
        let old = tmp.path().join("old");
        fs::create_dir(&old).unwrap();
        let lookup = |home: &Path| {
            resolve_at(
                &home.join("game-saves.json"),
                3,
                "racing",
                &super::super::game_data(home, 3, "racing"),
                true,
                |_| Ok(Some("driver".into())),
            )
            .unwrap()
            .unwrap()
        };
        let first = lookup(&old);
        let moved = tmp.path().join("moved");
        fs::rename(old, &moved).unwrap();
        let next = lookup(&moved);
        assert_eq!(next.id, first.id);
        assert_eq!(
            next.directory,
            super::super::game_data(&moved.canonicalize().unwrap(), 3, "racing")
        );
        assert_ne!(next.directory, first.directory);
    }

    // Spec: GUI-SAV-001
    #[test]
    fn legacy_adoption_and_new_assignments_are_scoped_by_game_and_profile() {
        let root = tempfile::tempdir().unwrap();
        let file = root.path().join("bindings");
        let adopt = |profile, game, folder: &str| {
            resolve_at(
                &file,
                profile,
                game,
                &root.path().join(folder),
                false,
                |_| Ok(Some("legacy".into())),
            )
        };
        assert!(adopt(10, "racing", "old").unwrap().unwrap().initialized);
        assert!(adopt(11, "racing", "duplicate").is_err());
        assert_eq!(
            adopt(10, "cards", "second-game").unwrap().unwrap().id,
            "legacy"
        );
        let other = resolve_at(&file, 11, "racing", &root.path().join("new"), true, |_| {
            Ok(None)
        })
        .unwrap()
        .unwrap();
        assert_ne!(other.id, "legacy");
    }

    // Spec: GUI-SAV-001
    #[test]
    fn assignment_survives_retry_and_cannot_cross_profiles() {
        let home = tempfile::tempdir().unwrap();
        let file = home.path().join("bindings");
        let dir = home.path().join("first");
        let reserve = || {
            resolve_at(&file, 1, "example", &dir, true, |_| Ok(None))
                .unwrap()
                .unwrap()
        };
        let first = reserve();
        assert_eq!(reserve().id, first.id);
        assert!(resolve_at(&file, 2, "example", &dir, true, |_| Ok(None)).is_err());
        let bound = resolve_at(&file, 1, "example", &dir, false, |id| {
            Ok(id.map(String::from))
        })
        .unwrap()
        .unwrap();
        assert!(bound.initialized);
        assert!(resolve_at(&file, 1, "example", &dir, true, |_| Ok(None)).is_err());
        assert!(
            resolve_at(&file, 1, "example", &dir, true, |_| Ok(Some(
                "other".into()
            )))
            .is_err()
        );
    }
}
