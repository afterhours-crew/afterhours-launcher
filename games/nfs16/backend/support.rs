//! Only typed session facts and a redacted server timeline leave the game module.
//! Free-form messages, paths, request files, dumps and account data stay out.
use super::{AppState, ID, cli::CliResult, reads, server, settings::Settings};
use crate::support::{Evidence, SESSION_LIMIT, Session};
use futures_util::{FutureExt, future::BoxFuture};
use serde_json::{Value, json};
use tauri::{AppHandle, Manager};

fn timestamp(s: &str) -> bool {
    (20..=30).contains(&s.len())
        && s.as_bytes().get(10) == Some(&b'T')
        && s.ends_with('Z')
        && s.bytes()
            .all(|b| b.is_ascii_digit() || b"-T:.Z".contains(&b))
}
fn choice(value: &Value, known: &[&str]) -> Value {
    json!(value.as_str().filter(|v| known.contains(v)))
}
fn summary(s: &Value, version: Option<&str>) -> Value {
    let mut result = json!({
        "id":s["id"], "installed_server_version":version,
        "action":choice(&s["action"], &["start","serve","setup"]),
        "state":choice(&s["state"], &["preparing","starting","activation","ready","stopping","finished","failed","interrupted"]),
        "crash_dumps":s["crash_dumps"].as_array().map(Vec::len),
        "unsupported_requests":s["server_log"]["unsupported_total"].as_u64(),
        "files":s["files"].as_array().into_iter().flatten().filter_map(|f| {
            let name=f["name"].as_str().filter(|n|reads::SESSION_FILES.contains(n))?;
            Some(json!({"name":name,"bytes":f["bytes"].as_u64(),"truncated":f["truncated"].as_bool()}))
        }).collect::<Vec<_>>(),
    });
    for key in ["started_utc", "ended_utc"] {
        result[key] = json!(s[key].as_str().filter(|v| timestamp(v)));
    }
    for level in ["error", "warn", "info", "debug", "trace", "other"] {
        result["server_log_levels"][level] = json!(s["server_log"]["levels"][level].as_u64());
    }
    // Only the supervisor can distinguish a server exit from cancellation.
    // The game has its own receipt. Keep the supervisor's free text local.
    if s["state"] == "failed" {
        match s["message"].as_str() {
            Some("Local server exited during startup.") => {
                result["failure"] = json!("server-startup-exit")
            }
            Some("Local server exited unexpectedly.") => {
                result["failure"] = json!("server-unexpected-exit")
            }
            _ => {}
        }
    }
    result
}
/// Only emit timestamp, severity and recognized event classes. A server can
/// put a token, profile path, account name or packet contents anywhere else.
fn timeline(text: &str) -> String {
    format_timeline(text, false)
}

/// Preserve the server's diagnostic class and only the bounded gameplay fields
/// needed to reconstruct a decision. A future record may contain private text.
fn gameplay(line: &str) -> Option<String> {
    let (_, raw) = line.split_once("afterhours::diagnostics: diagnostic=")?;
    if raw.len() > 64 * 1024 {
        return None;
    }
    let mut record: Value = serde_json::from_str(raw).ok()?;
    if record["schema"] != 1 {
        return None;
    }
    let event = record["event"].as_str()?;
    if !matches!(
        event,
        "pursuit.collision"
            | "pursuit.opening_collision"
            | "pursuit.walk_fine"
            | "pursuit.input_queue_full"
            | "pursuit.roadblock"
            | "pursuit.control"
            | "pursuit.payment"
            | "pursuit.debit"
            | "race.results_control"
            | "pursuit.visibility_report"
            | "pursuit.escape_sample"
            | "race.pacing"
            | "race.rival_car_replaced"
            | "race.rival_checkpoint_timeout"
            | "race.finished"
            | "race.retired"
            | "leaderboard.queued"
            | "reward.committed"
            | "story.phone"
    ) {
        return None;
    }
    let event = event.to_owned();
    let fields = record["fields"].as_object_mut()?;
    fields.retain(|name, value| match name.as_str() {
        // Preserve the host clock's retry key as an exact integer. The race's
        // reward and the pursuit charge can be consecutive 64-bit values.
        "reward_batch" => event == "race.finished" && (value.is_null() || value.is_u64()),
        "batch_id" => {
            matches!(
                event.as_str(),
                "reward.committed" | "pursuit.payment" | "pursuit.debit"
            ) && (value.is_null() || value.is_u64())
        }
        "opening_fines" if event == "pursuit.control" => value.as_array().is_some_and(|rows| {
            rows.len() <= 20
                && rows.iter().all(|row| {
                    let Some([code, amount]) = row.as_array().map(Vec::as_slice) else {
                        return false;
                    };
                    code.as_u64().is_some_and(|n| n < 20) && amount.is_u64()
                })
        }),
        "cars" | "officers" => {
            let Some(items) = value.as_array_mut() else {
                return false;
            };
            items.truncate(32);
            items.retain_mut(|item| {
                let Some(row) = item.as_object_mut() else {
                    return false;
                };
                row.retain(|key, v| gameplay_field(key, v));
                !row.is_empty()
            });
            true
        }
        "holds" => {
            let Some(flags) = value.as_object_mut() else {
                return false;
            };
            flags.retain(|key, v| {
                v.is_boolean()
                    && matches!(
                        key.as_str(),
                        "initial_delay" | "roadblock" | "spotter" | "close_pursuer"
                    )
            });
            true
        }
        "collision_officers" => value.as_array().is_some_and(|ids| {
            ids.len() <= 32
                && ids
                    .iter()
                    .all(|v| v.as_u64().is_some_and(|n| n <= u16::MAX as u64))
        }),
        _ => gameplay_field(name, value),
    });
    Some(format!("{event} {}", serde_json::to_string(fields).ok()?))
}

fn gameplay_field(key: &str, value: &Value) -> bool {
    match key {
        "decision" => matches!(
            value.as_str(),
            Some(
                "invalid_time"
                    | "no_watcher"
                    | "limited"
                    | "memory_full"
                    | "remembered"
                    | "trigger"
                    | "forwarded"
            )
        ),
        "kind" => matches!(value.as_str(), Some("state" | "fine")),
        "tracker"
        | "sequence"
        | "capacity"
        | "snapshot_action_total"
        | "total_fine"
        | "district_index"
        | "serializer"
        | "state"
        | "balance_before"
        | "balance_after"
        | "debited" => value.is_u64() || value.is_null(),
        "racer_engine_running"
        | "controlled"
        | "assigned"
        | "release_held"
        | "prompt_shown"
        | "surrender_available"
        | "chase_active"
        | "passed"
        | "enabled" => value.is_boolean(),
        "world_ms"
        | "host_frame_ms"
        | "participant"
        | "mode"
        | "id"
        | "officer"
        | "spotter"
        | "police_seconds"
        | "selector"
        | "action"
        | "amount"
        | "total_after_step"
        | "method"
        | "distance_m"
        | "hidden_seconds_left"
        | "event_id"
        | "standard_event_id"
        | "car"
        | "racer"
        | "revision"
        | "remaining_mm"
        | "skill"
        | "target_difference_m"
        | "candidate_index"
        | "group"
        | "message_hash"
        | "previous_car"
        | "next_gate"
        | "lap"
        | "crossings"
        | "last_gate"
        | "last_crossing_seconds"
        | "deadline"
        | "host_seconds"
        | "next_checkpoint"
        | "position"
        | "score"
        | "time_ms"
        | "race_ms"
        | "rep"
        | "total_rep_after"
        | "cash"
        | "objective" => value.is_number() || value.is_null(),
        "velocity_mps" | "position_m" => value
            .as_array()
            .is_some_and(|v| v.len() == 3 && v.iter().all(Value::is_number)),
        "crashed" | "chasing" | "replayed" | "requested_read" | "busted" => value.is_boolean(),
        "phase" => matches!(
            value.as_str(),
            Some("spotted" | "active" | "cooldown" | "ended")
        ),
        "prior_phase" => matches!(
            value.as_str(),
            Some("intro" | "pre_race" | "countdown" | "racing" | "outro")
        ),
        "outcome" => matches!(
            value.as_str(),
            Some(
                "limited"
                    | "zero"
                    | "surrendered"
                    | "evaded"
                    | "busted"
                    | "refused"
                    | "inactive"
                    | "charged"
                    | "no_charge"
                    | "ignored"
                    | "applied"
                    | "not_listed"
                    | "cleared_retired"
            )
        ),
        "reason" => matches!(
            value.as_str(),
            Some(
                "state_failed"
                    | "participant_inactive"
                    | "restart_relocation"
                    | "leave_processed"
                    | "range"
                    | "bound"
                    | "ended"
                    | "phase"
                    | "time"
                    | "no_thresholds"
                    | "queue_full"
                    | "counter_exhausted"
                    | "service_missing"
                    | "response_failed"
                    | "presentation_failed"
            )
        ),
        "exit" => matches!(
            value.as_str(),
            Some("completed" | "abandon" | "timed_out" | "restart")
        ),
        "report" => matches!(
            value.as_str(),
            Some("spotter_set" | "spotter_clear" | "lost" | "sees")
        ),
        "sight" => matches!(value.as_str(), Some("lost" | "sees" | "unreported")),
        "stage" => matches!(
            value.as_str(),
            Some(
                "eligible"
                    | "queued"
                    | "persisted"
                    | "failed"
                    | "begin"
                    | "end"
                    | "created"
                    | "prompt"
                    | "activation"
                    | "request"
                    | "availability"
                    | "not_due"
                    | "committed"
                    | "replayed"
            )
        ),
        "stored_after" => matches!(
            value.as_str(),
            Some("missing" | "unread" | "read" | "unavailable")
        ),
        "table" => matches!(value.as_str(), Some("StaticMessage" | "UgStaticMessages")),
        _ => false,
    }
}

fn format_timeline(text: &str, session_details: bool) -> String {
    use std::fmt::Write;
    let mut out = String::new();
    let mut unparsed = 0;
    for line in text.lines() {
        let mut words = line.split_ascii_whitespace();
        let (Some(time), Some(level)) = (words.next(), words.next()) else {
            unparsed += 1;
            continue;
        };
        if !timestamp(time) || !["ERROR", "WARN", "INFO", "DEBUG", "TRACE"].contains(&level) {
            unparsed += 1;
            continue;
        }
        if session_details && let Some(details) = gameplay(line) {
            let _ = writeln!(out, "{time} {level} {details}");
            continue;
        }
        let class = [
            "unsupported operation received",
            "handshake accepted",
            "listening",
            "missed deadline",
            "connection refused",
            "timed out",
            "failed to bind",
            "permission denied",
            "stopped",
        ]
        .into_iter()
        .find(|class| line.contains(class))
        .unwrap_or("event");
        let _ = write!(out, "{time} {level} {class}");
        if session_details {
            for word in words {
                let Some((key, value)) = word.trim_end_matches(',').split_once('=') else {
                    continue;
                };
                if (key == "event"
                    && [
                        "Application",
                        "Content",
                        "None",
                        "Replication",
                        "RpcNotifications",
                        "TimeSynced",
                    ]
                    .contains(&value))
                    || ([
                        "records",
                        "fragments",
                        "remaining",
                        "elapsed_ms",
                        "chunks",
                        "bytes",
                    ]
                    .contains(&key)
                        && value.len() <= 10
                        && value.parse::<u32>().is_ok())
                {
                    let _ = write!(out, " {key}={value}");
                }
            }
        }
        out.push('\n');
    }
    if unparsed > 0 {
        let _ = writeln!(out, "Unstructured lines omitted: {unparsed}");
    }
    out
}

async fn evidence(
    settings: Settings,
    id: String,
    session: Value,
    version: Option<String>,
) -> Evidence {
    let mut result = Evidence::default();
    result.files.push((
        "summary.json".into(),
        summary(&session, version.as_deref())
            .to_string()
            .into_bytes(),
    ));
    let file = "server.stderr.log";
    if let Some(record) = session["files"]
        .as_array()
        .and_then(|fs| fs.iter().find(|f| f["name"] == file))
    {
        match reads::file_text(&settings, id, file.into()).await {
            Ok(raw) => {
                result.files.push((
                    "server-timeline.log".into(),
                    timeline(&raw.text).into_bytes(),
                ));
                if raw.truncated || record["truncated"] == true {
                    result.missing.push(format!("{file}: truncated"));
                }
            }
            Err(_) => result.missing.push(format!("{file}: unreadable")),
        }
    } else {
        result.missing.push(format!("{file}: not recorded"));
    }
    result
}

pub(super) fn sessions(app: AppHandle) -> BoxFuture<'static, Result<Vec<Session>, String>> {
    async move {
        let settings = app.state::<AppState>().settings();
        if !settings.first_run_done {
            return Ok(Vec::new());
        }
        let list = match reads::session_list(&settings).await? {
            CliResult::Ok { value } => value,
            CliResult::Error { message, .. } => return Err(message),
        };
        let version = settings.server.is_none().then(server::in_use_tag).flatten();
        let sessions = list["sessions"]
            .as_array()
            .ok_or("Malformed session list")?;
        Ok(sessions
            .iter()
            .filter_map(|s| {
                let id = s["id"]
                    .as_str()
                    .filter(|v| reads::is_session_id(v))?
                    .to_owned();
                Some(Session {
                    game: ID,
                    started: s["started_utc"]
                        .as_str()
                        .filter(|s| timestamp(s))
                        .map(String::from),
                    read: evidence(settings.clone(), id.clone(), s.clone(), version.clone())
                        .boxed(),
                    id,
                })
            })
            .take(SESSION_LIMIT)
            .collect())
    }
    .boxed()
}

/// Export only a chosen local session. The window supplies its ID, an output
/// directory, and explicit consent for memory dumps. File paths and metadata
/// come from a fresh server listing of this run.
#[tauri::command]
pub async fn export_session(
    state: tauri::State<'_, AppState>,
    id: String,
    destination: std::path::PathBuf,
    dumps: bool,
) -> Result<std::path::PathBuf, String> {
    let settings = state.settings();
    if settings.server.is_some() || !destination.is_absolute() || !reads::is_session_id(&id) {
        return Err("Choose a local session and destination.".into());
    }
    let data = super::data::data_dir(&settings).ok_or("Missing session folder.")?;
    let list = match reads::session_list(&settings).await? {
        CliResult::Ok { value } => value,
        CliResult::Error { message, .. } => return Err(message),
    };
    let run = list["sessions"]
        .as_array()
        .and_then(|runs| runs.iter().find(|r| r["id"] == id))
        .ok_or("Session is no longer available.")?
        .clone();
    tauri::async_runtime::spawn_blocking(move || {
        let folder = reads::session_folder(&data, &id)?;
        let (label, report) = selected_evidence(
            &folder,
            &id,
            &run,
            list["crash_dump_directory"]["path"].as_str(),
            dumps,
        )?;
        crate::support::selected_archive(&destination, &label, report)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn selected_evidence(
    folder: &std::path::Path,
    id: &str,
    run: &Value,
    dump_root: Option<&str>,
    dumps: bool,
) -> Result<(String, Evidence), String> {
    use std::{fs, io::Read};
    let build = run["build"].as_str().unwrap_or("unknown-build");
    let profile = run["profile_name"].as_str().unwrap_or("unknown-profile");
    let date = run["started_utc"].as_str().unwrap_or("unknown-date");
    let exit = match run["game_exit_code"].as_i64() {
        Some(0) => "game-closed".into(),
        Some(code) => format!("game-exit-{:08X}", code as u32),
        None => "game-outcome-unknown".into(),
    };
    let mut report = Evidence::default();
    let mut manifest = summary(run, None);
    manifest["launcher_version"] = run["launcher_version"].clone();
    manifest["server_sha256"] = run["server_sha256"].clone();
    if run["id"] == id
        && let Some(receipt) = game_receipt(folder)
    {
        #[cfg(windows)]
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
        exit_evidence(&mut manifest, run, &receipt, |pid, code, start, end| {
            #[cfg(windows)]
            {
                let left = deadline.checked_duration_since(std::time::Instant::now())?;
                matched_crash(pid, code, start, end, left)
            }
            #[cfg(not(windows))]
            {
                let _ = (pid, code, start, end);
                None
            }
        });
    }
    manifest["server_build"] = json!(build);
    manifest["profile"] = json!(profile);
    manifest["game_exit"] = json!(exit);
    report.files.push((
        "session.json".into(),
        serde_json::to_vec_pretty(&manifest).map_err(|e| e.to_string())?,
    ));
    let mut logs = Vec::new();
    for entry in fs::read_dir(folder).map_err(|e| e.to_string())?.take(4096) {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name().to_string_lossy().to_string();
        let game_log = [".stderr.log", ".stdout.log"]
            .iter()
            .filter_map(|suffix| name.strip_suffix(suffix))
            .any(|stem| {
                stem == "game"
                    || stem.strip_prefix("game-").is_some_and(|n| {
                        !n.is_empty() && n.len() <= 6 && n.bytes().all(|b| b.is_ascii_digit())
                    })
            });
        if game_log
            || matches!(
                name.as_str(),
                "server.stderr.log" | "server.stderr.warn.log"
            )
        {
            logs.push((name, entry.path()));
        }
    }
    if matches!(run["action"].as_str(), Some("start" | "serve"))
        && !logs.iter().any(|(name, _)| name == "server.stderr.log")
    {
        report
            .missing
            .push("server.stderr.log: not recorded".into());
    }
    // The export budget can be smaller than the retained logs. Keep the
    // current server files first, followed by the game and newest rotations.
    logs.sort_unstable_by(|a, b| b.0.cmp(&a.0));
    for stem in ["server.stderr.warn", "server.stderr"] {
        let segments = folder.join(format!("{stem}.segments"));
        if !segments
            .symlink_metadata()
            .is_ok_and(|m| m.is_dir() && !reads::linked(&m))
        {
            continue;
        }
        let prefix = format!("{stem}.");
        let mut rotated = Vec::new();
        for entry in fs::read_dir(&segments)
            .map_err(|e| e.to_string())?
            .take(256)
        {
            let entry = entry.map_err(|e| e.to_string())?;
            let name = entry.file_name().to_string_lossy().to_string();
            if name
                .strip_prefix(&prefix)
                .and_then(|n| n.strip_suffix(".log"))
                .is_some_and(|n| n.len() == 6 && n.bytes().all(|b| b.is_ascii_digit()))
            {
                rotated.push((format!("segments/{name}"), entry.path()));
            }
        }
        rotated.sort_unstable_by(|a, b| b.0.cmp(&a.0));
        logs.extend(rotated);
    }
    let mut budget = 64 * 1024 * 1024u64;
    for (name, path) in logs {
        let meta = fs::symlink_metadata(&path).map_err(|e| e.to_string())?;
        if reads::linked(&meta) || !meta.is_file() || meta.len() > budget {
            report.missing.push(format!(
                "{name}: exceeds export bounds or is not an ordinary file"
            ));
            continue;
        }
        let mut raw = Vec::new();
        fs::File::open(path)
            .and_then(|f| f.take(meta.len()).read_to_end(&mut raw))
            .map_err(|e| e.to_string())?;
        budget -= meta.len();
        report.files.push((
            name,
            format_timeline(&String::from_utf8_lossy(&raw), true).into_bytes(),
        ));
    }
    if dumps {
        let root = dump_root.ok_or("Game crash dump folder unavailable.")?;
        for dump in run["crash_dumps"].as_array().into_iter().flatten() {
            let name = dump["name"].as_str().ok_or("Invalid crash dump name.")?;
            let path = std::path::Path::new(root).join(name);
            if path.parent() != Some(std::path::Path::new(root))
                || path.extension().is_none_or(|ext| {
                    !ext.eq_ignore_ascii_case("mdmp") && !ext.eq_ignore_ascii_case("dmp")
                })
            {
                continue;
            }
            let meta = path.symlink_metadata().map_err(|e| e.to_string())?;
            if reads::linked(&meta)
                || !meta.is_file()
                || meta.len() > budget
                || dump["bytes"].as_u64() != Some(meta.len())
            {
                report
                    .missing
                    .push(format!("{name}: unavailable or exceeds export bounds"));
                continue;
            }
            let mut bytes = Vec::new();
            fs::File::open(path)
                .and_then(|f| f.take(meta.len()).read_to_end(&mut bytes))
                .map_err(|e| e.to_string())?;
            budget -= meta.len();
            report.files.push((format!("dumps/{name}"), bytes));
        }
    }
    Ok((format!("{profile}-{build}-{date}-{exit}-{id}"), report))
}

/// The raw receipt stays local. A later Play can carry exactly one earlier
/// failure. Do not mix that failure with the current game's result or logs.
fn game_receipt(folder: &std::path::Path) -> Option<Value> {
    use std::io::Read;
    let path = folder.join("game-exit.json");
    let meta = path.symlink_metadata().ok()?;
    if reads::linked(&meta) || !meta.is_file() || meta.len() > 4096 {
        return None;
    }
    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .ok()?
        .take(4097)
        .read_to_end(&mut bytes)
        .ok()?;
    if bytes.len() > 4096 {
        return None;
    }
    serde_json::from_slice(&bytes).ok()
}

fn observed_failure(exit: &Value) -> Option<(u32, u32, &str, &str)> {
    let code = i32::try_from(exit["code"].as_i64()?).ok()? as u32;
    let pid = u32::try_from(exit["pid"].as_u64()?).ok()?;
    let start = exit["started_utc"].as_str().filter(|s| timestamp(s))?;
    let end = exit["ended_utc"].as_str().filter(|s| timestamp(s))?;
    (pid != 0 && code != 0 && start <= end).then_some((pid, code, start, end))
}

fn exit_evidence(
    manifest: &mut Value,
    run: &Value,
    receipt: &Value,
    mut lookup: impl FnMut(u32, u32, &str, &str) -> Option<Value>,
) {
    if receipt["code"] != run["game_exit_code"]
        || receipt.get("session_id").is_some_and(|id| id != &run["id"])
    {
        return;
    }
    if let Some((pid, code, start, end)) = observed_failure(receipt)
        && let Some(event) = lookup(pid, code, start, end)
    {
        manifest["windows_application_error"] = event;
    }
    let previous = &receipt["previous_failure"];
    let Some((pid, code, start, end)) = observed_failure(previous) else {
        return;
    };
    let number = previous["game_number"].as_u64().unwrap_or(0);
    let current = receipt["game_number"].as_u64().unwrap_or(0);
    if run["action"] != "serve"
        || !run["id"].as_str().is_some_and(reads::is_session_id)
        || receipt["session_id"] != run["id"]
        || previous["session_id"] != run["id"]
        || number == 0
        || number >= current
        || current > u64::from(u32::MAX)
        || (receipt.get("code").is_some()
            && !receipt["started_utc"]
                .as_str()
                .is_some_and(|time| timestamp(time) && end <= time))
        || (receipt["pid"] == previous["pid"] && receipt["started_utc"] == previous["started_utc"])
    {
        return;
    }
    let mut failure = json!({"game_number":number,"game_exit":format!("game-exit-{code:08X}")});
    if let Some(event) = lookup(pid, code, start, end) {
        failure["windows_application_error"] = event;
    }
    manifest["previous_game_failure"] = failure;
}

/// Correlate Application Error 1000 only with the game process observed by the supervisor.
/// Neither a reused PID nor an unrelated crash in the same session is sufficient.
#[cfg(windows)]
fn matched_crash(
    pid: u32,
    code: u32,
    start: &str,
    end: &str,
    timeout: std::time::Duration,
) -> Option<Value> {
    use std::path::PathBuf;
    let query = include_str!("application-error.ps1")
        .replace("GAME_PID", &pid.to_string())
        .replace("GAME_CODE", &format!("{code:08x}"))
        .replace("GAME_START", start)
        .replace("GAME_END", end);
    let exe = PathBuf::from(std::env::var_os("SystemRoot")?)
        .join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let output = super::cli::run_raw(
        &exe,
        &[
            "-NoProfile".into(),
            "-NonInteractive".into(),
            "-Command".into(),
            query,
        ],
        timeout,
    )
    .ok()?;
    if output.code != Some(0) {
        return None;
    }
    serde_json::from_str(output.stdout.trim()).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    // Spec: GUI-RUN-002
    #[test]
    fn selected_export_includes_only_its_timelines_and_consented_dumps() {
        let home = tempfile::tempdir().unwrap();
        let folder = home.path().join("chosen");
        let rotated = folder.join("server.stderr.segments");
        std::fs::create_dir_all(&rotated).unwrap();
        for path in [
            folder.join("api.json"),
            rotated.join("api.json"),
            home.path().join("server.stderr.log"),
        ] {
            std::fs::write(path, "secret").unwrap();
        }
        for path in [
            folder.join("game-2.stderr.log"),
            rotated.join("server.stderr.000003.log"),
        ] {
            std::fs::write(path, "2026-12-13T04:05:06Z WARN game: timed out secret").unwrap();
        }
        std::fs::write(home.path().join("test.dmp"), "dump").unwrap();
        let run = json!({"id":"abc","profile_name":"Rowan","build":"v0.6.4","crash_dumps":[{"name":"test.dmp","bytes":4}]});
        for consent in [false, true] {
            let (label, evidence) =
                selected_evidence(&folder, "abc", &run, home.path().to_str(), consent).unwrap();
            assert!(label.contains("Rowan-v0.6.4-unknown-date-game-outcome-unknown"));
            let names: Vec<_> = evidence
                .files
                .iter()
                .map(|(name, _)| name.as_str())
                .collect();
            assert!(
                names.contains(&"game-2.stderr.log")
                    && names.contains(&"segments/server.stderr.000003.log")
            );
            assert_eq!(names.contains(&"dumps/test.dmp"), consent);
            assert!(!names.contains(&"api.json") && !names.contains(&"server.stderr.log"));
            assert!(
                evidence
                    .files
                    .iter()
                    .all(|(_, bytes)| !String::from_utf8_lossy(bytes).contains("secret"))
            );
        }
    }

    // Spec: GUI-RUN-002, GUI-RUN-003 (selected session without a game receipt)
    #[test]
    fn report_server_exits_without_inventing_a_game_exit() {
        let home = tempfile::tempdir().unwrap();
        for (message, cause) in [
            ("Local server exited during startup.", "server-startup-exit"),
            (
                "Local server exited unexpectedly.",
                "server-unexpected-exit",
            ),
        ] {
            let run = json!({"id":"chosen","state":"failed","action":"serve","message":message});
            assert_eq!(summary(&run, None)["failure"], cause);
            let (_, evidence) =
                selected_evidence(home.path(), "chosen", &run, None, false).unwrap();
            let manifest: Value = serde_json::from_slice(&evidence.files[0].1).unwrap();
            assert_eq!(manifest["failure"], cause);
            assert_eq!(manifest["game_exit"], "game-outcome-unknown");
            assert!(!manifest.to_string().contains(message));
            let finished = json!({"state":"finished","message":message});
            assert!(summary(&finished, None)["failure"].is_null());
        }
        let stopped =
            json!({"state":"failed","message":"Server exited or was stopped before readiness."});
        assert_ne!(summary(&stopped, None)["failure"], "server-startup-exit");
    }

    // Spec: GUI-RUN-002 (a failed launch before server logging starts)
    #[test]
    fn report_the_missing_server_timeline_without_exporting_preparation_logs() {
        let home = tempfile::tempdir().unwrap();
        let folder = home.path();
        std::fs::write(folder.join("prepare.stderr.log"), "private").unwrap();
        let export = |action, state| {
            let run = json!({"id":"chosen","state":state,"action":action,"message":"private"});
            selected_evidence(folder, "chosen", &run, None, false)
                .unwrap()
                .1
        };
        for action in ["start", "serve"] {
            let report = export(action, "failed");
            assert_eq!(report.missing, ["server.stderr.log: not recorded"]);
            assert_eq!(report.files.len(), 1);
            assert!(!String::from_utf8_lossy(&report.files[0].1).contains("private"));
        }
        assert!(export("setup", "finished").missing.is_empty());
        std::fs::write(folder.join("server.stderr.log"), "ready").unwrap();
        assert!(export("serve", "failed").missing.is_empty());
    }

    // Spec: GUI-RUN-002
    #[test]
    fn selected_export_prioritizes_the_final_session_and_warning_segments() {
        let home = tempfile::tempdir().unwrap();
        let folder = home.path();
        let rotated = folder.join("server.stderr.segments");
        let warnings = folder.join("server.stderr.warn.segments");
        std::fs::create_dir(&rotated).unwrap();
        std::fs::create_dir(&warnings).unwrap();
        // Sparse older files exceed the export budget together.
        for n in 1..=16 {
            std::fs::File::create(rotated.join(format!("server.stderr.{n:06}.log")))
                .unwrap()
                .set_len(4 * 1024 * 1024)
                .unwrap();
        }
        let line = "2026-12-13T04:05:06Z WARN game: timed out";
        std::fs::write(folder.join("server.stderr.log"), line).unwrap();
        std::fs::write(rotated.join("server.stderr.000017.log"), line).unwrap();
        std::fs::write(warnings.join("server.stderr.warn.000003.log"), line).unwrap();
        std::fs::write(warnings.join("api.json"), "private").unwrap();
        let (_, report) =
            selected_evidence(folder, "abc", &json!({"id":"abc"}), None, false).unwrap();
        let names: Vec<_> = report.files.iter().map(|(name, _)| name.as_str()).collect();
        assert!(names.contains(&"server.stderr.log"));
        assert!(names.contains(&"segments/server.stderr.000017.log"));
        assert!(names.contains(&"segments/server.stderr.warn.000003.log"));
        assert!(!names.contains(&"segments/server.stderr.000001.log"));
        assert!(!names.iter().any(|name| name.contains("api.json")));
        assert!(
            report
                .missing
                .iter()
                .any(|name| name.contains("server.stderr.000001.log"))
        );
    }

    // Spec: GUI-RUN-002
    #[test]
    fn selected_export_keeps_typed_gameplay_fields_and_drops_unknown_data() {
        let line = |event: &str, fields: Value| {
            let item = json!({"schema":1,"event":event,"severity":"info","fields":fields,"secret":"private"});
            format!("2026-12-13T04:05:06Z INFO afterhours::diagnostics: diagnostic={item}")
        };
        let hit = line(
            "pursuit.collision",
            json!({
                "outcome":"charged","amount":150,"total_after_step":300,"world_ms":1250,
                "token":"private","account_id":98765,"reason":"private"
            }),
        );
        let race = line(
            "race.pacing",
            json!({
                "event_id":42,"group":133,"cars":[{"car":null,"skill":0.091,"velocity_mps":[1,2,3],"path":"private"}]
            }),
        );
        let chase = line(
            "pursuit.escape_sample",
            json!({
                "holds":{"close_pursuer":true,"private":true},"officers":[{"distance_m":75,"sight":"private"}]
            }),
        );
        let alien = line("private", json!({"amount":98765}));
        let finish = line(
            "race.retired",
            json!({
                "exit":"completed", "prior_phase":"outro", "reason":"leave_processed", "busted":false
            }),
        );
        let phone = line(
            "story.phone",
            json!({
                "table":"StaticMessage","message_hash":5566,"message":"private"
            }),
        );
        let text = [hit, race, chase, finish, phone, alien].join("\n");
        let export = format_timeline(&text, true);
        for expected in [
            "pursuit.collision",
            "charged",
            "150",
            "300",
            "1250",
            "race.pacing",
            "0.091",
            "\"group\":133",
            "leave_processed",
            "completed",
            "outro",
            "StaticMessage",
            "5566",
            "velocity_mps",
            "pursuit.escape_sample",
            "close_pursuer",
            "distance_m",
        ] {
            assert!(export.contains(expected), "{expected}: {export}");
        }
        for secret in ["private", "98765", "token", "account_id"] {
            assert!(!export.contains(secret));
        }
        assert!(!timeline(&text).contains("charged"));
    }

    // Spec: GUI-RUN-002 (only a selected session can export these fields)
    #[test]
    fn selected_finish_and_fine_keep_exact_batches_and_bounded_decisions() {
        let reward = 12_042_340_840_244_772_866_u64;
        let debit = reward + 1;
        let samples = [
            ("race.finished", json!({"reward_batch":reward})),
            ("reward.committed", json!({"batch_id":reward,"cash":4000})),
            (
                "race.results_control",
                json!({"stage":"begin","controlled":true,"assigned":false,"sequence":32}),
            ),
            (
                "pursuit.control",
                json!({"stage":"created","prompt_shown":false,"opening_fines":[[9,50]]}),
            ),
            (
                "pursuit.control",
                json!({"stage":"prompt","prompt_shown":true}),
            ),
            (
                "pursuit.control",
                json!({"stage":"request","outcome":"applied"}),
            ),
            (
                "pursuit.opening_collision",
                json!({"tracker":4,"decision":"limited","snapshot_action_total":null}),
            ),
            (
                "pursuit.collision",
                json!({"outcome":"refused","reason":"phase"}),
            ),
            (
                "pursuit.walk_fine",
                json!({"action":11,"amount":50,"outcome":"charged"}),
            ),
            (
                "pursuit.visibility_report",
                json!({"officer":34,"method":4,"report":"spotter_set","outcome":"cleared_retired","world_ms":12002}),
            ),
            ("pursuit.input_queue_full", json!({"capacity":64})),
            (
                "pursuit.roadblock",
                json!({"kind":"fine","passed":true,"enabled":false,"serializer":9}),
            ),
            (
                "pursuit.payment",
                json!({"outcome":"surrendered","total_fine":100,"batch_id":debit,"stage":"queued"}),
            ),
            (
                "pursuit.debit",
                json!({"stage":"committed","batch_id":debit,"amount":100,"debited":80,"balance_before":80,"balance_after":0}),
            ),
            (
                "pursuit.debit",
                json!({"stage":"replayed","batch_id":debit,"debited":0}),
            ),
            (
                "pursuit.debit",
                json!({"stage":"failed","reason":"response_failed","batch_id":debit}),
            ),
        ];
        for (event, expected) in samples {
            let mut fields = expected.clone();
            fields["account_id"] = json!(98765);
            fields["path"] = json!("private");
            let item = json!({"schema":1,"event":event,"severity":"info","fields":fields});
            let input = format!(
                "2026-12-12T16:09:13.381642Z  INFO afterhours::diagnostics: diagnostic={item}"
            );
            let export = format_timeline(&input, true);
            let (_, details) = export
                .split_once(&format!("{event} "))
                .unwrap_or_else(|| panic!("{event}: {export}"));
            assert_eq!(serde_json::from_str::<Value>(details).unwrap(), expected);
            assert!(!timeline(&input).contains(event));
        }
        let line = r#"2026-12-12T16:09:13Z INFO afterhours::diagnostics: diagnostic={"schema":1,"event":"pursuit.control","fields":{"opening_fines":[[9,"private"]],"batch_id":"private","reason":"private","decision":"private","stage":"private","controlled":"private"}}"#;
        assert!(!format_timeline(line, true).contains("private"));
    }

    #[test]
    fn free_text_and_unknown_fields_stay_out_of_export() {
        let s = json!({"id":"test","state":"private","directory":"private","started_utc":"private","message":"private","files":[{"name":"private"},{"name":"status.json","token":"private"}]});
        let safe = summary(&s, None).to_string();
        assert!(!safe.contains("private"));
        assert!(safe.contains("status.json"));
        assert_eq!(
            timeline("2026-10-18T08:18:59.657Z WARN module: timed out account=private\nprivate"),
            "2026-10-18T08:18:59.657Z WARN timed out\nUnstructured lines omitted: 1\n"
        );
    }

    // Spec: GUI-RUN-003
    #[test]
    fn match_each_game_with_its_own_receipt_and_exclude_unattributed_records() {
        let id = "ab".repeat(16);
        let run = json!({"id":id,"action":"serve","game_exit_code":-1});
        let receipt = json!({"session_id":id,"game_number":3,"pid":91,"code":-1,
            "started_utc":"2026-12-13T05:00:00Z","ended_utc":"2026-12-13T05:15:00Z",
            "previous_failure":{"session_id":id,"game_number":1,"pid":67,"code":-1073741819,
                "started_utc":"2026-12-13T03:00:00Z","ended_utc":"2026-12-13T04:00:00Z"}});
        let mut manifest = json!({});
        let mut seen = Vec::new();
        exit_evidence(&mut manifest, &run, &receipt, |pid, code, start, end| {
            seen.push((pid, code, start.to_owned(), end.to_owned()));
            (pid == 67).then(|| json!({"module":"NFS16.exe","offset":"000001"}))
        });
        assert_eq!(
            seen,
            vec![
                (
                    91_u32,
                    u32::MAX,
                    "2026-12-13T05:00:00Z".to_owned(),
                    "2026-12-13T05:15:00Z".to_owned()
                ),
                (
                    67_u32,
                    0xc0000005_u32,
                    "2026-12-13T03:00:00Z".to_owned(),
                    "2026-12-13T04:00:00Z".to_owned()
                )
            ]
        );
        assert!(manifest.get("windows_application_error").is_none());
        assert_eq!(
            manifest["previous_game_failure"]["windows_application_error"]["offset"],
            "000001"
        );
        for (field, invalid) in [
            ("pid", json!(0)),
            ("code", json!(0)),
            ("session_id", json!("cc".repeat(16))),
            ("game_number", json!(3)),
            ("game_number", json!(0)),
            ("started_utc", json!("private")),
            ("ended_utc", json!("2026-12-13T06:00:00Z")),
        ] {
            let mut bad = receipt.clone();
            bad["previous_failure"][field] = invalid;
            let mut manifest = json!({});
            exit_evidence(&mut manifest, &run, &bad, |pid, _, _, _| {
                assert_eq!(pid, 91);
                None
            });
            assert_eq!(manifest, json!({}));
        }
        // Legacy latest receipts still work without the two new fields.
        let legacy = json!({"pid":91,"code":-1,"started_utc":"2026-12-13T05:00:00Z","ended_utc":"2026-12-13T05:15:00Z"});
        let mut old = json!({});
        exit_evidence(&mut old, &run, &legacy, |pid, _, _, _| {
            assert_eq!(pid, 91);
            Some(json!({"offset":"000002"}))
        });
        assert_eq!(old["windows_application_error"]["offset"], "000002");
        assert!(old.get("previous_game_failure").is_none());
        let unknown = json!({"id":id,"action":"serve"});
        let pending =
            json!({"session_id":id,"game_number":2,"previous_failure":receipt["previous_failure"]});
        let mut manifest = json!({});
        exit_evidence(&mut manifest, &unknown, &pending, |pid, _, _, _| {
            assert_eq!(pid, 67);
            None
        });
        assert_eq!(
            manifest["previous_game_failure"],
            json!({"game_number":1,"game_exit":"game-exit-C0000005"})
        );
        let mut manifest = json!({});
        exit_evidence(&mut manifest, &unknown, &receipt, |_, _, _, _| {
            panic!("stale listing")
        });
        assert_eq!(manifest, json!({}));
    }

    // Spec: GUI-RUN-002, GUI-RUN-003 (the selected manifest; no Windows event reader)
    #[cfg(not(windows))]
    #[test]
    fn selected_export_keeps_the_earlier_game_failure_separate_from_the_latest_exit() {
        let home = tempfile::tempdir().unwrap();
        let folder = home.path();
        let id = "ab".repeat(16);
        let run = json!({"id":id, "action":"serve", "game_exit_code":0});
        let receipt = json!({"session_id":id, "game_number":2, "code":0, "pid":321,
            "started_utc":"2026-12-13T04:05:07Z", "ended_utc":"2026-12-13T04:15:00Z",
            "previous_failure":{"session_id":id, "game_number":1, "code":-1073741819,
                "pid":123, "started_utc":"2026-12-13T03:05:06Z",
                "ended_utc":"2026-12-13T04:05:06Z", "token":"private"}});
        let path = folder.join("game-exit.json");
        std::fs::write(&path, receipt.to_string()).unwrap();
        let export = || {
            let (label, report) = selected_evidence(folder, &id, &run, None, false).unwrap();
            assert!(label.contains("game-closed"));
            assert_eq!(report.files.len(), 1);
            let manifest: Value = serde_json::from_slice(&report.files[0].1).unwrap();
            assert_eq!(manifest["game_exit"], "game-closed");
            assert!(manifest.get("windows_application_error").is_none());
            assert!(!manifest.to_string().contains("private"));
            manifest
        };
        assert_eq!(
            export()["previous_game_failure"],
            json!({"game_number":1,"game_exit":"game-exit-C0000005"})
        );
        std::fs::write(&path, format!("{}{}", receipt, " ".repeat(4096))).unwrap();
        assert!(export().get("previous_game_failure").is_none());
        std::fs::write(&path, b"{").unwrap();
        assert!(export().get("previous_game_failure").is_none());
    }
}
