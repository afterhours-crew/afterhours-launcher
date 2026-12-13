//! Local, one-press support reports. Game providers list candidates once.
//! Expensive file reads are deferred until the shell has selected the newest three.
use crate::{diagnostics, folders};
use futures_util::{
    FutureExt,
    future::{BoxFuture, join_all},
};
use serde::Serialize;
use std::{
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
    time::SystemTime,
};
use tauri::{AppHandle, Manager};
use zip::{ZipWriter, write::SimpleFileOptions};

pub(crate) const SESSION_LIMIT: usize = 3;
#[derive(Default)]
pub(crate) struct Evidence {
    pub files: Vec<(String, Vec<u8>)>,
    pub missing: Vec<String>,
}
pub(crate) struct Session {
    pub id: String,
    pub game: &'static str,
    pub started: Option<String>,
    pub read: BoxFuture<'static, Evidence>,
}
pub(crate) type Provider = fn(AppHandle) -> BoxFuture<'static, Result<Vec<Session>, String>>;
#[derive(Default)]
pub(crate) struct Providers(Mutex<Vec<(&'static str, Provider)>>);
impl Providers {
    pub fn register(&self, id: &'static str, provider: Provider) {
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .push((id, provider));
    }
}

#[derive(Serialize)]
pub(crate) struct Saved {
    name: String,
    sessions: usize,
    partial: bool,
}

fn newest(mut sessions: Vec<Session>) -> Vec<Session> {
    sessions.sort_by(|a, b| b.started.cmp(&a.started));
    sessions.truncate(SESSION_LIMIT);
    sessions
}

fn directory(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("support-reports"))
}

fn archive(dir: &Path, report: Evidence, sessions: usize) -> Result<Saved, String> {
    write_archive(dir, report, sessions, "Afterhours-support")
}

/// Archive the evidence supplied for exactly one selected session. The caller
/// chooses the destination and the shell owns filesystem-safe archive names.
pub(crate) fn selected_archive(
    dir: &Path,
    label: &str,
    report: Evidence,
) -> Result<PathBuf, String> {
    let mut safe = String::new();
    for c in label.chars() {
        let c = if c.is_alphanumeric() || matches!(c, '-' | '_' | '.') {
            c
        } else {
            '-'
        };
        if safe.len() + c.len_utf8() > 190 {
            break;
        }
        safe.push(c);
    }
    let saved = write_archive(dir, report, 1, &format!("Afterhours-{safe}"))?;
    Ok(dir.join(saved.name))
}

fn write_archive(
    dir: &Path,
    report: Evidence,
    sessions: usize,
    prefix: &str,
) -> Result<Saved, String> {
    let write = || -> Result<Saved, Box<dyn std::error::Error>> {
        std::fs::create_dir_all(dir)?;
        let temp = tempfile::NamedTempFile::new_in(dir)?;
        let mut zip = ZipWriter::new(temp);
        let options =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        let mut summary =
            format!("Afterhours support report\nSessions: {sessions}\n\nIncluded files\n");
        for (name, data) in report.files {
            summary.push_str(&format!("{name}\n"));
            zip.start_file(name, options)?;
            zip.write_all(&data)?;
        }
        let partial = !report.missing.is_empty();
        if partial {
            summary.push_str("\nUnavailable or incomplete\n");
            summary.push_str(&report.missing.join("\n"));
        }
        zip.start_file("summary.txt", options)?;
        zip.write_all(summary.as_bytes())?;
        let temp = zip.finish()?;
        let stamp = crate::time::utc(SystemTime::now())
            .unwrap_or_default()
            .replace(':', "-");
        let suffix = temp
            .path()
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy();
        let name = format!("{prefix}-{stamp}-{}.zip", suffix.trim_start_matches(".tmp"));
        temp.persist_noclobber(dir.join(&name))?;
        Ok(Saved {
            name,
            sessions,
            partial,
        })
    };
    write().map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) async fn save_support_report(
    app: AppHandle,
    game: Option<String>,
) -> Result<Saved, String> {
    let providers = app
        .state::<Providers>()
        .0
        .lock()
        .map_err(|_| "Session sources unavailable.")?
        .clone();
    let mut report = Evidence::default();
    let mut candidates = Vec::new();
    for (id, result) in join_all(
        providers
            .into_iter()
            .filter(|(id, _)| game.as_deref().is_none_or(|g| g == *id))
            .map(|(id, list)| list(app.clone()).map(move |result| (id, result))),
    )
    .await
    {
        match result {
            Ok(sessions) => candidates.extend(sessions),
            Err(_) => report
                .missing
                .push(format!("{id}: session list unavailable")),
        }
    }
    let chosen = newest(candidates);
    let count = chosen.len();
    for s in chosen {
        let prefix = format!("sessions/{}/{}", s.game, s.id);
        let evidence = s.read.await;
        report.files.extend(
            evidence
                .files
                .into_iter()
                .map(|(name, data)| (format!("{prefix}/{name}"), data)),
        );
        report.missing.extend(
            evidence
                .missing
                .into_iter()
                .map(|note| format!("{prefix}: {note}")),
        );
    }
    let dir = directory(&app)?;
    tauri::async_runtime::spawn_blocking(move ||{
        for (name,op) in [("diagnostics.jsonl",None),("last-failed-launch.jsonl",Some("launch".to_owned()))] {
            match diagnostics::diagnostic_report(op,game.clone()) {
                Ok(Some(text)) if !text.is_empty()=>report.files.push((format!("launcher/{name}"),text.into_bytes())),
                Ok(None) if name=="last-failed-launch.jsonl"=>(),
                _=>report.missing.push(format!("{name}: unavailable")),
            }
        }
        let versions=serde_json::json!({"launcher":app.package_info().version.to_string(),"os":std::env::consts::OS,"arch":std::env::consts::ARCH});
        report.files.push(("versions.json".into(),serde_json::to_vec_pretty(&versions).map_err(|e|e.to_string())?));
        archive(&dir,report,count)
    }).await.map_err(|e|e.to_string())?
}

#[tauri::command]
pub(crate) async fn open_support_reports(app: AppHandle) -> Result<(), String> {
    folders::open("launcher", "support reports", move || directory(&app)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn newest_three_across_games_and_fewer_when_available() {
        let session = |game, id: &str| Session {
            game,
            id: id.into(),
            started: Some(id.into()),
            read: async { Evidence::default() }.boxed(),
        };
        for count in 0..=5 {
            let input = (0..count)
                .map(|i| session(if i % 2 == 0 { "a" } else { "b" }, &i.to_string()))
                .collect();
            let ids: Vec<_> = newest(input).into_iter().map(|s| s.id).collect();
            assert_eq!(
                ids,
                (0..count)
                    .rev()
                    .take(3)
                    .map(|i| i.to_string())
                    .collect::<Vec<_>>()
            );
        }
    }
    #[test]
    fn partial_archive_is_readable_and_repeated_saves_are_distinct() {
        use std::io::Read;
        let dir = tempfile::tempdir().unwrap();
        let saved = archive(
            dir.path(),
            Evidence {
                files: vec![("test.log".into(), b"test".to_vec())],
                missing: vec!["session log unavailable".into()],
            },
            1,
        )
        .unwrap();
        assert!(saved.partial);
        assert_ne!(
            saved.name,
            archive(dir.path(), Evidence::default(), 0).unwrap().name
        );
        let mut zip =
            zip::ZipArchive::new(std::fs::File::open(dir.path().join(saved.name)).unwrap())
                .unwrap();
        assert_eq!(zip.len(), 2);
        let mut text = String::new();
        zip.by_name("test.log")
            .unwrap()
            .read_to_string(&mut text)
            .unwrap();
        assert_eq!(text, "test");
        text.clear();
        zip.by_name("summary.txt")
            .unwrap()
            .read_to_string(&mut text)
            .unwrap();
        assert!(text.contains("session log unavailable"));
    }
}
