# Launcher diagnostics, version 1

A support report must answer three questions. What did the user request? Which component acted on it? What outcome did that component actually observe? A launcher can establish that a server started a game process. Confirming that a particular mod rendered in that process requires separate evidence from the game.

## Ownership

| Owner                   | Responsibility                                                                                                                                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native shell            | Assign the launcher run ID, build identity and write time. Validate and append events, rotate files, recover abandoned operations and serve reports.                                                 |
| Window shell            | Offer `DiagnosticOperation` to any producer. Allocate an attempt ID and monotonic timer, serialize window writes, capture renderer errors and provide the shared report action.                      |
| Game or feature adapter | Define what constitutes acceptance, observation and failure for its operation. Pass the attempt ID through IPC, match asynchronous evidence to its source and classify errors before recording them. |

One click or background install attempt gets one ID. A retry gets a new ID. Switching sessions, reconnecting a transport and restarting a server must preserve the identity of the action being followed. An event about a different session must stay out of that attempt. An ambient event such as a settings read error can omit the attempt entirely.

## Record format

Each line is one UTF-8 JSON object conforming to the [version 1 event schema](diagnostic-event-v1.schema.json). The shell supplies `schema`, `run`, `utc`, `at_ms`, `build` and the producer's `event` name. `utc` is display time in UTC. `at_ms` is Unix time in milliseconds. Use `elapsedMs`, measured from the request with a monotonic clock, for operation duration. Before executable hashing completes, `build` contains the package version. Subsequent records also identify the executable by SHA-256.

`operation` names the action family, such as `launch` or `update`. `attempt` identifies one invocation. `game` identifies the owning game from the registry and is absent for launcher-wide actions. `session` is the adapter's opaque session ID. Native evidence may carry just the attempt and game for correlation within a run. The report key is the pair of run and attempt IDs. A later run that discovers an interruption or checks an installer handoff uses `originRun` to identify the earlier run.

The schema lists all accepted fields. Omit unavailable optional data. Producers must supply short labels or classifications, limited to 256 UTF-8 bytes with no control characters. Keep credentials, endpoints, command lines, personal paths, response bodies, stack dumps and save contents out of the journal. Profile display names and opaque server IDs are permitted and will appear in copied reports. A new producer may add an event name using existing fields. Adding a field or changing a field’s meaning or wire type requires a new schema version. Readers skip unsupported versions and malformed lines.

## Operation lifecycle

| Phase         | Evidence required                                                                         | Recovery after launcher interruption |
| ------------- | ----------------------------------------------------------------------------------------- | ------------------------------------ |
| `requested`   | A producer began the action.                                                              | Pending                              |
| `accepted`    | The responsible component acknowledged the request.                                       | Pending                              |
| `observed`    | The adapter witnessed the requested effect.                                               | Resolved                             |
| `handoff`     | Another process took responsibility for completing the action.                            | Resolved for interruption detection  |
| `finished`    | The adapter witnessed completion or a normal end.                                         | Resolved                             |
| `failed`      | A refusal, classified error, evidence mismatch or explicit observation deadline occurred. | Resolved                             |
| `cancelled`   | The action was superseded or deferred.                                                    | Resolved                             |
| `interrupted` | The shell recovered an abandoned run with a pending request.                              | Resolved                             |

An event without a phase adds evidence without changing recovery state. Later evidence can refine an observation or handoff. For example, an adapter can observe a process and then discover a profile mismatch, or an installer can return an error after handoff. Failure to observe a process before a deadline identifies a timeout. It does not establish a crash.

## Implementing an adapter

Create a `DiagnosticOperation` when the action begins. Pass its ID with the command and use its `event` method for later observations. Supply the game's registry ID for game actions. A feature that has no server, profiles or child process can omit all three. The shell's recovery and report code dispatch on the phase and operation fields.

```ts
if (!game.updates) return;
const copy = new DiagnosticOperation("backup", game.id);
try {
  await game.updates.backup(from, to);
  await copy.event("backup.saved", {}, "finished");
} catch (error) {
  await copy.event("backup.failed", { stage: "write" }, "failed");
  throw error;
}
```

For game launches, record the requested profile at selection time. Record the effective profile from the arguments used to start the session. A reused session keeps its original profile. With `profileKnown: true`, an absent `effectiveProfile` means the session started without a pack. With `profileKnown: false`, the effective profile is unknown. A named profile always keeps its literal name. The server's game-running status supplies process evidence and a PID when available. Starting the server child or receiving a successful Play response supplies acceptance only. The observation deadline is 120 seconds. Closing the game records an end without inferring an exit code.

For launcher updates, record the source and target versions, verified download, deferral, installer handoff and any failure stage. A later launcher opening compares the recorded target with its own version. Renderer exceptions, native panics, WebView crash-report discovery and unclean launcher exits have distinct event names. On Windows the WebView record identifies a dump and its modification time. A dump found on disk can predate the run that found it.

On Windows the native launcher also checks whether its visible, non-minimized window can answer from the mounted launcher document. Two consecutive missed checks record `webview.unavailable`. The first subsequent reply records `webview.recovered`. This covers a frozen document or WebView2's error page even when Windows creates no dump. Each check returns one boolean and reads no page text.

## Storage and reports

The journal lives in the launcher's local `diagnostics` directory. Each run owns a locked active marker. Opening another launcher skips markers held by a live process. On recovery, the shell appends an interruption to each unresolved attempt in the abandoned run, preserving its game, operation, attempt and build. Recovery is limited to retained records. A clean launcher exit removes its marker.

A run rotates its current segment before the next write after reaching 256 KiB and retains one previous segment. Startup prunes older closed runs, reserving room for the new run among eight. Live runs are exempt. Write failures surface in the launcher. Both report buttons call the same shell command. Game Logs supplies the game ID to scope session discovery.

`diagnostic_report` with no operation returns up to 150 recent records across runs. With an operation and optional game ID it returns up to 100 records for the latest failed or interrupted matching attempt, in time order. It returns null when no failure matches. Saving a support report flushes pending window writes first. A single press writes a local ZIP under `support-reports`. Game plugins register a session provider at startup. The shell selects the latest three sessions by start time across the requested games and reads only those sessions. A failed provider or missing log is listed in `summary.txt`; available evidence is still saved. Each session has a typed summary and, when available, a server timeline containing timestamps, severity and recognized event classes. Free-form server messages, credentials, EA logs, recordings and crash dumps stay out. No report is uploaded.

## Conformance

A new adapter must exercise its success and refusal paths, including any delayed evidence its protocol can produce. The journal tests cover concurrent runs, interruption recovery, schema filtering, scoped reports, rotation and a torn final line. The launch adapter tests cover stale session events, deadlines, unknown profiles and a known mismatch. An end-to-end game or installer test is a separate check of the underlying program's behavior.

## Selected NFS session export

From **Logs → Sessions**, select a run by time, profile and server build, then choose **Export this session**. Its ZIP contains a session manifest, a file summary and redacted timelines for that run's server stderr, retained numbered segments, warning log and game stdout/stderr where available. The 64 MiB input budget prioritises current files, then recent warning and server segments, newest first within each group. For recognised version 1 gameplay events, the selected timeline retains numeric measurements, flags and a fixed set of decision labels. This lets support distinguish a charged hit from a limited hit and compare the race clocks without exporting arbitrary fields. Unknown payloads, account IDs, paths and free text stay out of the timeline. A historical run can have an unknown game outcome even when the server stopped successfully.

The manifest includes a Windows faulting module and offset only when a local Application Error event matches the observed executable, PID, creation time, exit window and exception. Memory dumps are a separate per-export choice and may contain personal data. Other sessions, API connection records, save files, credentials and process arguments are outside the export list. The summary identifies missing or oversized files.
