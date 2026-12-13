//! Import the server-owned part of an older career into its launcher assignment.
use super::{ID, data, settings::Settings};
use crate::home::{GameStorageAdapter, LegacyProfile, copy_tree};
use std::{fs, path::Path};

pub struct Storage;

const LEGACY_DATA: &str = "server-data";

impl GameStorageAdapter for Storage {
    fn legacy_data_subdirectory(&self) -> Option<&'static str> {
        Some(LEGACY_DATA)
    }

    fn id(&self) -> &'static str {
        ID
    }

    fn import(&self, profile: &LegacyProfile<'_>, destination: &Path) -> Result<(), String> {
        let settings =
            crate::settings::Store::open(profile.settings.to_owned(), profile.identifier);
        let stored: Settings = settings.game(ID, true);
        let explicit = profile
            .assigned
            .map(|a| a.directory.clone())
            .or(stored.data_dir);
        let required = profile.assigned.is_some_and(|a| a.initialized)
            || (explicit.is_some() && stored.first_run_done);
        let source = if let Some(path) = explicit {
            Some(path)
        } else if profile.id == 1 && profile.identifier != crate::settings::PREVIEW_IDENTIFIER {
            data::default_data_dir()
        } else {
            let mut candidates = profile
                .homes
                .iter()
                .map(|home| {
                    crate::profiles::profile_root(home, profile.id)
                        .join("games")
                        .join(ID)
                        .join(LEGACY_DATA)
                })
                .collect::<Vec<_>>();
            if profile.id == 1 {
                candidates.extend(profile.homes.iter().map(|home| home.join("server")));
            }
            candidates.into_iter().find(|p| p.exists())
        };
        let Some(source) = source else {
            return Ok(());
        };
        if !source.is_absolute() {
            return Err(format!(
                "Invalid legacy career location: {}",
                source.display()
            ));
        }
        if !source.try_exists().map_err(|e| e.to_string())? {
            if required {
                return Err(format!(
                    "Reconnect the assigned career folder {} and restart the launcher.",
                    source.display()
                ));
            }
            return Ok(());
        }
        if let Some(target) = profile.assigned
            && !super::reads::is_session_id(&target.id)
        {
            return Err("Invalid assigned driver identifier.".into());
        }
        import_data(&source, destination)?;
        if let Some(target) = profile.assigned.filter(|a| a.initialized)
            && !destination
                .join("artifacts/account")
                .join(format!("{}.sqlite", target.id))
                .is_file()
        {
            return Err(format!(
                "Cannot find the assigned driver in {}.",
                source.display()
            ));
        }
        Ok(())
    }
}

fn import_data(source: &Path, destination: &Path) -> Result<(), String> {
    // Older versions allowed picking an arbitrary existing directory.
    // Only copy entries the NFS server owns, with the same writer lock as Reset.
    let entries = [
        "artifacts",
        "backups",
        "bin",
        "content",
        "settings.json",
        data::ACCOUNT_FILE,
        data::POINTER_FILE,
        "pending-save-deletion.json",
    ];
    let mut recognized = false;
    for name in entries.iter().chain([&data::LOCK_FILE]) {
        if source.join(name).try_exists().map_err(|e| e.to_string())? {
            recognized = true;
            break;
        }
    }
    if !recognized {
        return Ok(());
    }
    let lock = fs::File::options()
        .read(true)
        .write(true)
        .truncate(false)
        .create(true)
        .open(source.join(data::LOCK_FILE))
        .map_err(|e| e.to_string())?;
    lock.try_lock().map_err(|e| {
        format!(
            "Stop the server using {} before importing its data. {e}",
            source.display()
        )
    })?;
    for name in entries {
        let path = source.join(name);
        copy_tree(&path, &destination.join(name))
            .map_err(|e| format!("{}: {e}", path.display()))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{components, home};
    use serde_json::json;

    fn put(path: &Path, value: impl AsRef<[u8]>) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, value).unwrap();
    }

    // Spec: GUI-DIR-001
    // Spec: GUI-DIR-002
    // Spec: GUI-DIR-003
    #[test]
    fn copied_install_reopens_both_careers_and_can_revert_its_component_offline() {
        let tmp = tempfile::tempdir().unwrap();
        let install = tmp.path().join("first launcher");
        let old = tmp.path().join("previous launcher data");
        let custom = tmp.path().join("custom career location");
        let second = old.join("profiles/2/games").join(ID).join(LEGACY_DATA);
        let id1 = "a".repeat(32);
        let id2 = "b".repeat(32);
        let mut assignments = Vec::new();
        for (profile, source, id) in [(1, &custom, &id1), (2, &second, &id2)] {
            put(&source.join(format!("artifacts/account/{id}.sqlite")), id);
            put(&source.join("backups/test-point/save"), id);
            put(&source.join("artifacts/launcher/v0.6.4/history"), id);
            assignments.push(json!({"profile":profile,"game":ID,"target":{"id":id,"directory":source,"initialized":true}}));
        }
        put(&old.join("game-saves.json"), json!(assignments).to_string());
        put(&old.join("profiles.json"), br#"{"active":2,"revision":2,"people":[{"id":2,"name":"Two","picture":"style","image":"custom picture"}]}"#);
        put(&old.join("window.json"), "window");
        put(&old.join("EBWebView/Default/Local Storage/data"), "sound");
        put(&custom.join("unrelated"), "leave here");
        let component = components::Component {
            game: ID,
            id: "server",
            releases: "",
            public_key: None,
            asset: "program.zip",
            executable: "program",
            file: "program",
            notices: vec!["LICENSE"],
        };
        let store = components::store_dir(&old, &component);
        for tag in ["v0.6.3", "v0.6.4"] {
            let path = store.join(tag).join("program");
            put(&path, tag);
            put(&store.join(tag).join("LICENSE"), "notice");
            put(
                &store.join(tag).join("installed.json"),
                json!({"tag":tag, "executable_sha256":crate::pin::sha256_file(&path).unwrap()})
                    .to_string(),
            );
        }
        put(
            &store.join("active.json"),
            br#"{"tag":"v0.6.4","previous":"v0.6.3"}"#,
        );
        fs::create_dir(&install).unwrap();
        let prepare =
            |path: &Path| home::prepare_in(path, std::slice::from_ref(&old), "test", &[&Storage]);
        let lock = fs::File::create(second.join(data::LOCK_FILE)).unwrap();
        lock.lock().unwrap();
        assert!(prepare(&install).unwrap_err().contains("Stop the server"));
        assert!(!install.join(home::DIRECTORY).exists());
        drop(lock);
        let home = prepare(&install).unwrap();
        assert_eq!(
            fs::read(old.join("profiles.json")).unwrap(),
            fs::read(home.join("profiles.json")).unwrap()
        );
        assert!(
            !home
                .join("profiles/2/games")
                .join(ID)
                .join(LEGACY_DATA)
                .exists()
        );
        let next = tmp.path().join("other drive");
        home::copy_tree(&install, &next).unwrap();
        fs::remove_dir_all(install).unwrap();
        fs::remove_dir_all(custom).unwrap();
        fs::remove_dir_all(&old).unwrap();
        // An unrelated PC has its own registry, which this prepared copy must ignore.
        put(&old.join("game-saves.json"), "invalid host registry");
        let moved = prepare(&next).unwrap();
        let bindings: serde_json::Value =
            serde_json::from_slice(&fs::read(moved.join("game-saves.json")).unwrap()).unwrap();
        for (entry, expected) in bindings.as_array().unwrap().iter().zip([id1, id2]) {
            let relative = Path::new(entry["target"]["directory"].as_str().unwrap());
            assert!(relative.is_relative());
            let actual = moved.join(relative);
            assert_eq!(
                fs::read_to_string(actual.join(format!("artifacts/account/{expected}.sqlite")))
                    .unwrap(),
                expected
            );
            assert_eq!(
                fs::read_to_string(actual.join("backups/test-point/save")).unwrap(),
                expected
            );
            assert_eq!(
                fs::read_to_string(actual.join("artifacts/launcher/v0.6.4/history")).unwrap(),
                expected
            );
            assert!(!actual.join("unrelated").exists());
        }
        let store = components::store_dir(&moved, &component);
        assert_eq!(
            components::active(&component, &store).unwrap().tag,
            "v0.6.4"
        );
        components::revert(&component, &store).unwrap();
        let active = components::active(&component, &store).unwrap();
        assert_eq!(active.tag, "v0.6.3");
        assert!(active.path.with_file_name("LICENSE").is_file());
    }
}
