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
    directory: &Path,
    provision: bool,
    inspect: impl FnOnce(Option<&str>) -> Result<Option<String>, String>,
) -> Result<Option<SaveTarget>, String> {
    let identity = active(app)?.ok_or("Choose a launcher profile first.")?;
    let registry = session(app)?.path.with_file_name("game-saves.json");
    resolve_at(&registry, identity.id, game, directory, provision, inspect)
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

fn resolve_at(
    file: &Path,
    profile: u32,
    game: &str,
    directory: &Path,
    provision: bool,
    inspect: impl FnOnce(Option<&str>) -> Result<Option<String>, String>,
) -> Result<Option<SaveTarget>, String> {
    let directory = resolved_path(directory)?;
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
    if assigned.is_some_and(|e| e.target.directory != directory) {
        return Err("The assigned save is in another folder. Open its original location.".into());
    }
    if entries
        .iter()
        .any(|e| e.target.directory == directory && (e.profile != profile || e.game != game))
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
            return Ok(Some(target.clone()));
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
        target: target.clone(),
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
