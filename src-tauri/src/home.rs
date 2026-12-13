//! One installation owns one movable directory. Publish a first import before
//! Tauri starts any plugin or webview. A published directory always wins.
use std::{
    fs, io,
    path::{Path, PathBuf},
};
use tauri::utils::config::AppDirectoriesOverride;

pub const DIRECTORY: &str = "AfterhoursData";

/// The config's pre-0.6.5 distribution-specific data root, then the earlier
/// split config/data locations. A preview never imports the normal launcher.
fn legacy_homes(config: &tauri::Config) -> Vec<PathBuf> {
    let mut homes = Vec::new();
    if let Some(AppDirectoriesOverride::Root(path)) = &config.app.app_directories_override
        && let Ok(name) = path.strip_prefix("$LOCALDATA")
        && let Some(local) = dirs::data_local_dir()
    {
        homes.push(local.join(name));
    }
    for dir in [dirs::config_dir(), dirs::data_local_dir()]
        .into_iter()
        .flatten()
    {
        let path = dir.join(&config.identifier);
        if !homes.contains(&path) {
            homes.push(path);
        }
    }
    homes
}

pub(crate) fn prepare(config: &tauri::Config) -> Result<PathBuf, String> {
    let exe = tauri::process::current_binary(&tauri::Env::default()).map_err(|e| e.to_string())?;
    let mut install = exe.parent().ok_or("Missing launcher directory.")?;
    // The distributed macOS executable lives inside a signed application bundle.
    if cfg!(target_os = "macos")
        && install.ends_with("Contents/MacOS")
        && let Some(bundle) = install.ancestors().nth(2)
        && bundle.extension().is_some_and(|ext| ext == "app")
    {
        install = bundle.parent().ok_or("Missing application directory.")?;
    }
    prepare_in(install, &legacy_homes(config), &config.identifier, crate::games::storage_adapters())
        .map_err(|e| format!("Cannot prepare launcher storage in {}. Close older launchers and local servers, and check the folder is writable. {e}", install.display()))
}

fn ordinary(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return false;
        }
    }
    meta.is_dir() || meta.is_file()
}

fn exists(path: &Path) -> io::Result<bool> {
    match fs::symlink_metadata(path) {
        Ok(meta) if ordinary(&meta) => Ok(true),
        Ok(_) => Err(io::Error::other(format!(
            "Unsupported linked or special file: {}",
            path.display()
        ))),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e),
    }
}

/// Copy only ordinary files and directories into an unpublished staging tree.
pub(crate) fn copy_tree(from: &Path, to: &Path) -> io::Result<()> {
    copy_selected(from, to, &|_| false)
}

fn copy_selected(from: &Path, to: &Path, skip: &impl Fn(&Path) -> bool) -> io::Result<()> {
    if exists(from)? && from.is_dir() {
        let parent = to
            .ancestors()
            .find(|p| p.exists())
            .ok_or_else(|| io::Error::other("Missing import directory"))?;
        if parent.canonicalize()?.starts_with(from.canonicalize()?) {
            return Err(io::Error::other(format!(
                "Choose a launcher folder outside the old data at {}.",
                from.display()
            )));
        }
    }
    copy_filtered(from, to, skip)
}

fn copy_filtered(from: &Path, to: &Path, skip: &impl Fn(&Path) -> bool) -> io::Result<()> {
    if skip(from) || !exists(from)? {
        return Ok(());
    }
    if from.is_dir() {
        fs::create_dir_all(to)?;
        for entry in fs::read_dir(from)? {
            let entry = entry?;
            copy_filtered(&entry.path(), &to.join(entry.file_name()), skip)?;
        }
    } else if !to.try_exists()? {
        fs::create_dir_all(
            to.parent()
                .ok_or_else(|| io::Error::other("Missing destination"))?,
        )?;
        fs::copy(from, to)?;
    }
    Ok(())
}

pub struct LegacyProfile<'a> {
    pub id: u32,
    pub identifier: &'a str,
    pub homes: &'a [PathBuf],
    pub settings: &'a Path,
    pub assigned: Option<&'a crate::profiles::saves::SaveTarget>,
}

/// Games interpret their former data layout. The shell supplies every
/// destination, controls publication, and owns the save assignment registry.
pub trait GameStorageAdapter {
    fn id(&self) -> &'static str;
    /// Legacy subdirectory under a profile's games/<id>/ owned by this adapter.
    fn legacy_data_subdirectory(&self) -> Option<&'static str> {
        None
    }
    fn import(&self, profile: &LegacyProfile<'_>, destination: &Path) -> Result<(), String>;
}

pub(crate) fn prepare_in(
    install: &Path,
    old: &[PathBuf],
    identifier: &str,
    games: &[&dyn GameStorageAdapter],
) -> Result<PathBuf, String> {
    let home = install.join(DIRECTORY);
    let io = |e: io::Error| e.to_string();
    let lock = fs::File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(install.join(".afterhours-storage.lock"))
        .map_err(io)?;
    lock.lock().map_err(io)?;
    if exists(&home).map_err(io)? {
        // Check writability even on a copied or read-only installation.
        tempfile::NamedTempFile::new_in(&home).map_err(io)?;
        return Ok(home);
    }
    let stage = tempfile::Builder::new()
        .prefix(".afterhours-import-")
        .tempdir_in(install)
        .map_err(io)?;
    for legacy in old {
        if !exists(legacy).map_err(io)? {
            continue;
        }
        // Some installers occupied the same directory as the old data.
        // Import launcher-owned entries only, never the surrounding install.
        for name in [
            "settings.json",
            "profiles.json",
            "game-saves.json",
            "window.json",
            "games",
            "profiles",
            "servers.json",
            "servers",
            "diagnostics",
            "support-reports",
            "EBWebView",
        ] {
            copy_selected(&legacy.join(name), &stage.path().join(name), &|p| {
                // A game copies its persistent data under its writer lock.
                games.iter().any(|adapter| {
                    adapter.legacy_data_subdirectory().is_some_and(|name| {
                        p.ends_with(Path::new("games").join(adapter.id()).join(name))
                    })
                })
            })
            .map_err(|e| format!("{}: {e}", legacy.join(name).display()))?;
        }
    }
    crate::profiles::saves::import(stage.path(), old, identifier, games)?;
    fs::rename(stage.path(), &home).map_err(io)?;
    Ok(home)
}
