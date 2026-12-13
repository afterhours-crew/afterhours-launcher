// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Where the game is. A guess, not a check: the command-line launcher's
//! `check` decides whether a directory is the supported build.

use std::path::{Path, PathBuf};

/// Executable that marks an installation directory.
pub const GAME_EXECUTABLE: &str = "NFS16.exe";

/// Directories where the EA app and Origin installed the game by default,
/// on each fixed drive letter.
fn candidates() -> Vec<PathBuf> {
    let mut out = Vec::new();
    if cfg!(windows) {
        for drive in ["C", "D", "E", "F", "G"] {
            for folder in [
                "Program Files\\EA Games\\Need for Speed",
                "Program Files (x86)\\Origin Games\\Need for Speed",
                "EA Games\\Need for Speed",
                "Origin Games\\Need for Speed",
                "Games\\Need for Speed",
            ] {
                out.push(PathBuf::from(format!("{drive}:\\{folder}")));
            }
        }
    }
    out
}

/// The folder holding this launcher's executable.
pub fn launcher_dir() -> Option<PathBuf> {
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(Path::to_path_buf))
}

/// Suggested game installations, independent of the launcher location.
fn search(
    usual: impl IntoIterator<Item = PathBuf>,
    exists: impl Fn(&Path) -> bool,
) -> Vec<PathBuf> {
    let mut found = Vec::new();
    for dir in usual {
        if !found.contains(&dir) && exists(&dir.join(GAME_EXECUTABLE)) {
            found.push(dir);
        }
    }
    found
}

#[tauri::command]
pub fn detect_game_dirs() -> Vec<PathBuf> {
    search(candidates(), Path::is_file)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_directories_with_the_executable_are_reported() {
        let base =
            std::env::temp_dir().join(format!("afterhours-gui-detect-{}", std::process::id()));
        let with = base.join("with");
        let without = base.join("without");
        std::fs::create_dir_all(&with).unwrap();
        std::fs::create_dir_all(&without).unwrap();
        std::fs::write(with.join(GAME_EXECUTABLE), b"x").unwrap();
        let found = search(
            [with.clone(), without.clone(), base.join("missing")],
            Path::is_file,
        );
        assert_eq!(found, vec![with.clone()]);
        std::fs::remove_dir_all(base).unwrap();
    }
}
