# Afterhours Launcher

[![Discord](https://img.shields.io/badge/Discord-join%20the%20community-5865F2?logo=discord&logoColor=white)](https://discord.gg/sgTK56j3gm)
[![Patreon](https://img.shields.io/badge/Patreon-support%20the%20project-F96854?logo=patreon&logoColor=white)](https://www.patreon.com/cw/AfterhoursCrew)

A launcher for recomped and preserved games and the custom servers that bring
them back, with one experience for players across all of them: a
console-style home, a hub for each game, mods, downloads and settings that
work the same way for every game.

Each game is a module of its own (docs/GAME-MODULES.md). The launcher
installs what a game needs, such as its server, from the game's own signed
releases, keeps it up to date, and lets players see and manage it in one
place. The first game is Need for Speed (2015), with the
[Afterhours 2015](https://github.com/afterhours-crew/afterhours-2015)
community server; more are coming.

Need for Speed (2015) can launch with a mod pack built in Frosty Mod Manager.
Choose the pack in **Mods**. [How to play a Frosty pack](#playing-a-frosty-pack-in-need-for-speed-2015)

**Want your game in the launcher?** Get in touch on
[Discord](https://discord.gg/sgTK56j3gm).

It is a Tauri 2 desktop app with a Svelte frontend, and updates itself from
this repository's GitHub releases. Nothing about a game, its server or its
safety rules lives here; this app is the Play button in front of them.

**Preview stage.** The shell, the component downloads, the installer, the
updater, the release workflows and Need for Speed's screens are in place.
Each screen reads the game's server through its JSON commands; what a server
does not report yet stays in view, marked "Coming in a future update" the
same way on every screen (design/README.md). Releases are published on this
repository's Releases page. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Isolated prologue installer preview

`scripts/preview-package.mjs --server-package <folder> --out <new-folder>`
checks a clean canonical terminal package's source/target/hash and runs the GUI
contract against its executable. It produces an explicit Tauri config and
allowlisted server inputs. The normal release pin and verified sidecar stay
unchanged; About still reports the production pin separately from the candidate.
Build with `pnpm tauri build --no-bundle --config <new-folder>/tauri-preview.json`,
then `pnpm tauri bundle --bundles nsis --config <new-folder>/tauri-preview.json`.
Use the same config for both commands. No updater signing or release publication
is needed for this local preview.

The installer is named **Afterhours Prologue Preview** and uses the distinct
`crew.afterhours.launcher.prologue-preview` identifier. Its settings and server
data are under `AfterhoursData` in the preview installation. The preview
imports only its own earlier settings and careers. Automatic updates are off.
Package only the matching executables, licenses, build identity and test
instructions; never preseed an account or include extracted game content.

## Launcher diagnostics

Choose **Create support report** in **Settings → Community & Support** or in a game’s **Logs**. One press saves a local ZIP with launcher diagnostics, build information and up to three recent sessions. **Show in folder** opens the ZIP’s location.

The launcher keeps these records locally in its `diagnostics` folder. Each run keeps two 256 KiB log segments; older closed runs are trimmed on startup. An unlocked active marker on the next start means the previous run ended without a clean exit. On Windows, a WebView crash record identifies a dump reported by WebView2; its contents stay out of the report. Command lines, pairing tokens, save contents and raw server responses are excluded.

The [diagnostics specification](docs/DIAGNOSTICS.md) defines the event format, operation lifecycle and report contents.

## Playing a Frosty pack in Need for Speed (2015)

In Frosty Mod Manager, create a pack, add the mod files and apply them in the author's load order. Click **Launch** once to build the pack. In Afterhours, open **Mods**, select the pack and turn on **Use this pack**. If the local server is already hosting, choose **Restart server and play** to start a session with the new selection.

## Run it

If the Windows launcher fails before its main window opens, it shows a native
startup error dialog and writes `startup-error.json` in its launcher data folder once that folder is ready.
If that folder cannot be written, the dialog gives the temporary report path or
reports both write failures. The report contains the initialization stage, error,
version and resolved directories, without settings, command arguments, tokens or
save contents. It stays local; review it before sharing because paths can include
your Windows username. The native dialog uses the existing MIT-licensed `rfd`
0.16.0 dependency and does not require a working webview.

1. Install the [Tauri prerequisites](https://tauri.app/start/prerequisites/)
   for your platform, Rust 1.98.1 (selected by `rust-toolchain.toml`), Node 24
   and pnpm.
2. In this repository:

   ```sh
   pnpm install --frozen-lockfile
   pnpm sidecar
   pnpm tauri dev
   ```

   `pnpm dev` alone opens the window in a browser for styling work. Nothing
   runs there; add `?sample` to the address (`http://localhost:1420/?sample`)
   to look at the screens with the made-up records in
   `games/nfs16/window/state/sample.ts`. A banner says so, and production builds leave
   that code out. `&hosting` adds a `serve` session without a game
   (`&hosting=game` with one playing in it), `&noplay` a server without
   `play` and `&feed` a server
   log that keeps arriving. On the Map, sample cars lap a block of a made-up
   map four times a second; `&nomapfeed` is a server without `map-feed`.

   The launcher ships no server: a game's setup downloads the latest signed
   release of its server into the launcher's folder (`src-tauri/src/components.rs`),
   and a server an earlier launcher shipped beside itself is taken over into
   that folder on the first start. `pnpm sidecar` downloads the release
   pinned in `games/nfs16/server-pin.json`, which the window's types and the
   contract check (`pnpm contract`) are made from; no build needs it. To run
   another server build while developing, set `AFTERHOURS_EXE` to it; release
   builds ignore that variable. The published server is a Windows program, so
   development builds on Linux and macOS always need `AFTERHOURS_EXE`.

   `AFTERHOURS_EXE` must name a single-executable `Afterhours` build: in an
   afterhours-2015 checkout, `cargo build -p nfs-afterhours-bundle` writes it
   to `target/debug/Afterhours.exe`. A standalone `nfs-afterhours` does not
   work here: without `--server`, which the launcher never passes, it looks
   for `nfs-server` next to itself, so the first run's file check fails with
   "No nfs-server executable next to this launcher".

3. The first run asks for the game folder, runs the server's read-only check
   and asks for a driver name. Then the garage opens. Play runs `start` on
   Windows and `serve` elsewhere.

   Server runs `serve` for this PC's own server: the server without a game,
   shown as "Hosting · server running". Like every session it needs the game folder (`--game-dir`);
   on Windows the server also runs `start`'s game checks for `serve`, so
   a game can join later, and the launcher never passes `--server-only`. Play then starts the game in that session with `play` when
   `version --json` lists capability `play`; the session goes Starting →
   In game and back to hosting when the game closes. A server without
   `play` (v0.3.0) offers "Restart with game" instead, which stops the
   serve session and runs `start`. Stop while in game closes the game, then
   the server. The phase comes from the session's `action` and
   `game_running` (from its game process ID in older records):
   `sessionPhase` in `games/nfs16/window/state/launchbar.ts`.

`pnpm bundle` builds the per-user NSIS installer without updater artifacts
(those need the signing key; see [RELEASING.md](RELEASING.md)).

### Without installing

Each release also has `Afterhours_<version>_x64-portable.zip`:
`Afterhours2015Launcher.exe`, the licence and `portable.txt`; a game's setup
downloads its server. Its marker tells the launcher it was not
installed (`src-tauri/src/info.rs`). That copy still checks for updates,
but cannot install them: it offers Ask me and Off, and **Download** opens the
new version's release page. `node scripts/portable-zip.mjs --exe <launcher.exe> --out <folder>`
builds it from a release build, on Windows. The
preview shows that copy with `?sample&noinstall`.

### Moving the launcher and its saves

Keep the launcher in its own writable folder. Installed and portable copies both
keep `AfterhoursData` beside the executable. It contains profiles and pictures,
per-game saves and recovery copies, settings, session history, support reports,
and installed component versions with their notices.

Close the launcher and its local servers, then copy the entire launcher folder.
Open the copied launcher to use the same profile, career and downloaded components
offline. Select the game folder in setup or Settings if the game itself moved.
Keep `AfterhoursData` when replacing the portable package.

On the first start after upgrading, the launcher copies earlier launcher data
and each profile's local career into its folder. Leave any custom save drive
connected for the import. The original data remains available to the old version.
Once the folder is prepared, reopening it uses its own data on any PC.

## How it works

Each game can show what you are doing on Discord, under its own name; the
launcher itself shows nothing. Settings → General → **Show Activity on
Discord** turns it on for every game, off by default, and Discord's own
activity-sharing setting must also allow it. Need for Speed shares only that
you are starting the game, driving (solo or hosting) or hosting, and for how
long: driver names, save data, mods, server addresses and story details are
never included. Gameplay works without Discord. Two games running at once
each show their own activity. See [Discord presence](docs/DISCORD.md) for how
a game provides one, and the validation and implementation boundaries.

Profile → Story shows the saved prologue position and previews another checkpoint
without changing the save. Restart story and Skip prologue select its endpoints;
Cancel returns to the saved marker. With a server that reports `story-preview`,
the selection requests an exact server preview of objectives to complete or reopen.
Apply sends that same preview proof back to the server, which owns process checks,
the save backup and the transaction. A timed-out reply causes a fresh read rather
than an automatic retry. Remote saves are read from their selected server; edit
them from the launcher on that server's PC. Checkpoints remain unavailable for
Apply until the server supports their native game restart path. The development
sample previews changes but cannot write a save.

Local story reads use the bundled command and selected data folder even after
the local API stops. The command checks the real session and save-writer locks;
remembered API settings do not imply that a server is running. After an owned or
adopted session ends, the view refreshes through a bounded shutdown grace period.
An unavailable remote server never falls back to this PC's save.

The timeline keeps checkpoint names, completion history and edit previews. It
omits the current-position badge, repeated future-step labels and the inline
controller hint; the range still announces its saved position to screen readers.

When Skip needs a first car, the server supplies the authored choices; picking one
requests a new proof before Apply becomes available. Missing or malformed choice
fields are refused. A compatible server supports the opening and completed
prologue endpoints; intermediate steps remain progress markers. Restart story
requires `story-restart` and explicitly previews a whole-career reset, including
later story progress, cars, parts, money, REP, unlocks and race records. It is
available even at the opening checkpoint. The final button says “Back up and
restart story”; the server verifies a full backup before its atomic transaction.
Identity, settings and saved designs remain. An older server without the
capability does not offer this action. Ordinary CLI checkpoint changes retain
their previous reward-preserving behavior.

After a story write, the launcher reloads the authoritative story, active profile
and save list. Old profile reads cannot overwrite a newer refresh or server
selection. A failed refresh clears the old car and exposes a retry instead of
continuing to display unconfirmed inventory. This also refreshes a starter car
selected when skipping the prologue.
Local profile and save-list reads use the selected data folder even when a saved
local API address remains after shutdown. Local car/map pictures use their scoped
cache files and local preparation commands; remote selections stay on their API.

The Story view also supports a standard gamepad: left/right previews a step,
up/down moves between controls, A activates the focused control, and B cancels a
preview. Connecting a controller or returning focus while a button is held never
activates it; release it first. Keyboard and pointer controls remain available.

```text
window (Svelte)  --invoke-->  src-tauri (Rust)  --spawn-->  Afterhours2015Server.exe  --spawn-->  Afterhours2015Server.exe supervise
                 <--events--                   <--stdout--  (bundled, pinned)          --> server role, NFS16.exe
```

The Rust side runs the bundled server and reports what it says. `check`,
`status`, `stop` and `play` run with `--json` within a deadline and their object
comes back to the window, and so do the read-only `profile`,
`profile --list` and `sessions` behind Profile and Logs, asked for only when
`version --json` lists their capability. The log viewer reads one named file
of one session folder (`reads.rs`), bounded at the server's 4 MB log limit
and without following links. A session is the server's own `setup`, `serve` or
`start` command running as a windowless child; its console lines arrive as
`session-output` events, its statuses as `session-status` events, and its
exit as `session-exit`. The supervisor is a separate process, exactly as it
is for a terminal user.

**Your server, as any server** (roadmap track 8). When `version --json`
lists `api`, sessions run with `--api`: the supervisor serves the session
over HTTP on `127.0.0.1` (`GET /v1/status`, `/v1/events`, `POST /v1/stop`,
`/v1/play`, `GET`/`PUT /v1/settings`, `GET /v1/profile`), and the window
follows it there, as it would a server on another PC. `connection.rs` reads
the address and token from `api --json`, turns the event stream (statuses,
diagnostics, map frames) into the usual `session-output`, `session-status`
and `map-feed` events, reopens a stream that breaks while the session lives,
and sends Stop and Play to the API. While it follows a session, World reads
and saves traffic and rivals through `/v1/settings` (a save is the
`settings` record's `traffic_percent` and `rival_limit` as JSON; the running
server applies it within about a second), and Profile reads the selected
save through `/v1/profile`; the records are the same as the `settings` and
`profile` commands print. Without a followed session, or when its API cannot
answer (unreachable, or a server from before these routes), they run the
commands as before; another save than the selected one always comes from
`profile`. The
command's own output then holds only its `session` and `final` lines (why it
was refused, if it was), so nothing in the session depends on the window:

- **Closing the launcher stops your server.** The window asks the session to
  stop, shows "Stopping your server before the launcher closes", waits
  until the session is over (at most 90 seconds), then closes. If the server
  does not stop in time, the window stays open and says so.
- **A reopened launcher reconnects.** When a session is still running (an
  earlier window crashed or was killed), the window follows it through its
  API, Stop works, and closing stops it as above.

Talking to its own server on `127.0.0.1` is not a network call: nothing
leaves the PC.

**Only the API.** The window reaches every server, its own included, by
address and token. For this PC it chooses a port and a token once (kept in
its settings as `local_api`), starts its server with `--api --api-port
<port>` and the token in `AFTERHOURS_API_TOKEN`, and from then on asks
that API for everything: status, events, World, Profile and every save,
sessions and their logs, decoding car pictures and the map, and the
pictures themselves, which the app's `afterhours://` protocol fetches from
`GET /v1/content/<file>` with the token (a page cannot send it). It runs
no other command and reads no server file while it has an address and
token; an unreachable server says so. When the launcher opens, it starts
its own server (`serve`) if none runs, so World, Profile and Play work at
once, and Play starts the game in that session. Servers without the API
(the pinned release until the pin moves) keep the earlier command path.

**Your servers** (the Server screen; `servers.rs`). The Servers panel lists
this PC's own server and every saved server on another PC; pressing a row
uses that server, and Play, World, Profile, Map and Logs follow it. The
list is `servers.json` beside `settings.json`: each entry's name, address,
token, when it was added, when it last answered, the version and
capabilities it last reported and when a game last played on it, plus which
entry is in use and what closing does. The entry in use is mirrored into
`settings.json` as `server`, which every command reads, so one server is
reached at a time. While the screen is open every saved server is checked
(`GET /v1/info`, two seconds each, all at once, every thirty seconds), and
each row shows a dot and a word: _In use_, _Online_, _Not reachable_, _New
token_ (the server refused it), _Older_ (no session API). A server that
is off still shows what it was.

**Sharing this PC's server** (Server → This PC → Let your other PCs use
this server). The launcher then starts its server with `--server-only
--listen <this PC's address>` and shows the pairing code
`<address>:<port>/<token>` with a Copy button; the game no longer runs on
this PC. It takes effect from the server's next start, and Windows may ask
to allow it through the firewall.

**Adding a server on another PC** (Server → Add a server). Paste the
pairing code the other PC's Server screen copied (or the address, then the
token) and press Check: the launcher asks that server's API with the token
and says what answered, which features work here, how many drivers are
saved there and whether a game is playing, or why it cannot be used (not
reachable, token refused, an older server without the API, this PC's own
server). Save and use picks it at once; Save for later keeps it in the
list. From then on the window follows that server exactly as it follows
its own: status, console, map markers, World and Profile come from its API
and Stop stops it (asked twice), but closing the launcher leaves it
running. There is no command to fall back to for another PC, so an
unreachable server says so. Starting a server here is refused; Play starts
the game on this PC with `start --remote <address> --token <token>`
(afterhours-2015 #172), which relays it to that server, and the window
follows that local session until the game closes, then Stop stops the
game, not the server. A saved server can be renamed, forgotten (not while
in use) or given a new pairing code when its token changed.

**Picking** (`server_use`). Picking a server on another PC while this PC's
own server runs stops that server first, because a game here can talk to
one server only, unless it is shared, in which case it keeps running for
the other PCs. A game that is playing right now blocks the switch. Picking
This PC again starts this PC's own server when it is off.

**Connection logs** (`connlog.rs`). The launcher keeps its own log per
server under `games/nfs16/servers/` in the launcher's folder
(`AfterhoursData` beside the executable), at most 1 MiB each (the
oldest lines go): picked, connected and reconnected, stopped answering,
token refused, not reachable, a stop sent, a game started, renamed, a new
pairing code. Each line also goes to the window as a _Launcher_ row of the
Server screen's live log, and Logs → Connections shows each server's log.

**Closing while a shared server runs.** A server that is not shared is
stopped when the launcher closes, as before. A shared one may be in use by
your other PCs, so the window asks: _Keep running_ closes the launcher and
leaves the server (Server shows it next time), _Stop and close_ stops it
first. "Always do this" remembers the answer; Settings → General changes
it.

Without `api`, older servers keep the earlier paths. With `events`, sessions
run with `--events`: the server prints one JSON `event` record per line
(`games/nfs16/schemas/event.schema.json`) instead of console text, and `cli.rs` turns
`status`, `diagnostic`, `session` and a failed `final` into the same
`session-output` lines the console text gave and forwards `map-feed`
records as `map-feed` events; `status --json` is polled. A server without
`events` (v0.3.0) keeps the console-text path. Lines are bounded at 2 MiB;
a longer one is left out and noted. These sessions write to pipes the
window owns, so the window will not close while one runs.

The Map draws the game's own world map from `map-images`. With `map-feed`
the newest frame of the session's event stream becomes its markers
(`games/nfs16/window/state/mapfeed.ts`): every driver in a local session is you,
then traffic and roaming rivals, keyed by world connection, kind and the
server's id; the spawn ring is a circle at the traffic policy's radii
around each driver, labelled approximate because the policy spawns ahead
of the driver. A frame with no world session, the session leaving `ready`
or its end clears them. The Layers panel switches each kind on or off.

The updater (`tauri-plugin-updater`) checks this repository's
`releases/latest/download/latest.json`. Its decisions are pure functions in
`src/lib/state/updates.ts`: never install while any session runs, never
offer a downgrade, and stay quiet offline. A launcher update never changes a
game's server, which updates on its own (docs/GAME-MODULES.md). The rules are in
[docs/ROADMAP.md](docs/ROADMAP.md#updater-rules).

World's traffic and rivals are the server's `settings --json`
(`world-settings`): traffic as a multiple of the game's own amount, up to the
server's maximum, and rivals as a number from 0 to 15 or Auto. They are read
when World opens and after a session ends, and saved on change
(`--traffic <percent>`, `--rivals <count>|original`). A server that reports
`live` applies a save to a running session within about a second; on older
servers a running session keeps the values it started with, so the controls
rest while one runs. The scale and what a saved value shows as are
`games/nfs16/window/state/world.ts`.

Car pictures come from the server too. When `version --json` lists
`car-images` and the profile reports no picture set (`car_images` is
`null`, after the first run or when the content changed), the window runs
`car-images --json` in the background (`images.rs`) and reads the profile
again; until then, and for any car without a picture, the screens show a
graphite tile with a car icon. Which picture shows is
`games/nfs16/window/state/carimages.ts`.

The types for the server's JSON are generated from the JSON Schemas in
`games/nfs16/schemas/` (`pnpm types`), and CI runs the pinned executable's JSON commands
against those schemas (`pnpm contract`).

**Community & Support** (Settings → Community & Support; `src/lib/state/support.ts`).
The Discord, then Patreon (monthly), each opening in the system browser
through the opener plugin (their hosts are in
`src-tauri/capabilities/default.json`). The Garage's side panel ends with the
same link now and then: not in the first three opens, then at most once a
fortnight, with a Hide for now button; `settings.json` counts the opens
(`launches`) and stamps each showing (`support_shown_utc`). More places to
chip in are entries in the same table; one whose page name is not filled in is
left out everywhere. Nothing is gated on it.

## Security

- **Content Security Policy** (`tauri.conf.json`): scripts, styles and
  fonts come only from the app itself; images from the app, `data:` and the
  asset protocol. The window loads nothing from the network; the updater's
  check runs in Rust.
- **Asset protocol, one folder.** Car pictures are the only files the window
  reads from disk directly, through Tauri's asset protocol
  (`convertFileSrc`). Its static scope is empty. At start-up, after the
  settings change and after `car-images` runs, `images.rs` allows exactly
  `<data folder>/artifacts/content/car-images` of the data folder in use
  (the local data directory of the active game profile), and
  nothing else: saves, logs, the game folder and the rest of the content
  cache stay unreadable through it. The window also refuses a picture path
  the profile names outside its `car_images` folder (`insideDir`, tested).
- **Everything else goes through commands**: the server's JSON commands
  with deadlines and output bounds, and the log viewer's one allow-listed
  file of one session folder (`reads.rs`), bounded and without following
  links.

## Repository layout

| Path                 | What                                                                                                                                                                                                                                                                                                      |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `games/games.json`   | the games this launcher is built with: the one entry point (`docs/GAME-MODULES.md`)                                                                                                                                                                                                                       |
| `games/<id>/`        | everything of one game: `window/` (its screens, hub, setup, state and sample records), `backend/` (its Rust plugin), `server-pin.json` (the server release it bundles), `schemas/` (that server's `--json` output), `contract/` (the check of that output) and `game.json` (what the build needs to know) |
| `src/`               | the launcher's shell: `App.svelte`, `lib/console` (the console kit), `lib/games` (the game module interface and the generated registry), `lib/state` (routes, update rules, the launcher's own store), `lib/views` (home, Add a game, Settings), `lib/components`                                         |
| `src-tauri/`         | the launcher's Rust core: `settings.rs` (the settings file: the launcher's own and a slice per game), `info.rs` (what this build is), `pin.rs` (pins and the games list), `games.rs` (generated: each game's plugin), `startup.rs`; `capabilities/` (window permissions)                                  |
| `scripts/`           | `games.mjs` (derives the registries from `games/games.json`), `server-pin.mjs` (fetch, verify, bump, per game), `gen-types.mjs`, `contract.mjs` (runs each game's check), `versions.mjs`, `updater-manifest.mjs`, `tokens.mjs`, `release/`                                                                |
| `design/`            | `tokens.json` from the design system, the design rules, the app icon source                                                                                                                                                                                                                               |
| `.github/workflows/` | `ci.yml`, `prepare-release.yml`, `release-tag.yml`, `release.yml` (`v*` tags; signed installer and `latest.json`)                                                                                                                                                                                         |

## Checks

### Prologue preview artifacts

The existing CI workflow can build a paired preview entirely on GitHub. Dispatch
it on the launcher branch with the exact canonical server commit:

```sh
gh workflow run ci.yml --ref <launcher-branch> -f preview_server_revision=<40-character-server-commit>
```

The `afterhours-prologue-preview` artifact contains an unsigned NSIS installer,
a matching portable ZIP, source/build hashes and startup results. It builds the
server from `afterhours-crew/afterhours-2015` with its locked toolchain and canonical
packager, checks the actual CLI contract, and bundles the candidate using the
isolated preview identity. The normal server release pin remains unchanged.
No release, tag, signing key or owner machine is needed to produce these files.

After building, the disposable Windows runner installs the package at its default
per-user location, checks registration and candidate hashes, and reads the actual
first-run `Find your game` heading through Windows accessibility. It closes that
window normally and checks the extracted portable ZIP as well. It never completes
setup or launches a game. `scripts/Test-PreviewStartup.ps1` refuses to run outside
a GitHub-hosted Windows job. Failed reports are uploaded too: require a successful
run and `startup-check.json` with `status: passed` before handing off the package.
This tests installer/startup on the runner; the owner's Windows environment and
full new-user gameplay remain separate acceptance checks.

For a local build-only portable preview, use `scripts/portable-zip.mjs --exe
<built-launcher.exe> --out <new-folder> --preview-input <preview-package-output>`
after committing the launcher source. It rechecks the candidate bytes instead of
silently substituting the release-pinned server. Building does not execute the
installer or GUI. Unsigned-publisher prompts occur when Windows runs downloaded
executables; the repository's existing Authenticode policy is unchanged.

```sh
pnpm format:check && pnpm versions && pnpm check && pnpm test
pnpm sidecar && pnpm contract
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

CI runs these on Linux and Windows, compiles the app, runs the contract check
and builds the Windows installer as an unsigned artifact. One Rust test is
ignored by default because it needs a running server session: it follows a
real `--api` session and stops it through the API (see
`a_real_session_is_followed_and_stopped_through_its_api` in
`games/nfs16/backend/connection.rs` for how to run it). See
[CONTRIBUTING.md](CONTRIBUTING.md), [RELEASING.md](RELEASING.md) and
[AGENTS.md](AGENTS.md).

The CLI contract suite uses Node 24's SQLite support to construct disposable
accounts from the public storage format. A server advertising story editing must
pass successful read/preview/apply, first-car choice, backup, retry, rewind and
stale-plan checks. The fixture builder is test tooling; the application does not
edit databases. Use `AFTERHOURS_EXE` to check a candidate build without changing
the release pin. These checks do not establish game or physical-controller acceptance.

## License

[MPL-2.0](LICENSE). The server a game's setup downloads is MPL-2.0 too; its
license and third-party notices are kept beside it in the launcher's folder. Font:
DM Sans (`@fontsource/dm-sans` 5.3.0) under the SIL Open Font License 1.1,
vendored through fontsource. Icons: [Tabler Icons](https://tabler.io/icons)
(`@tabler/icons-svelte` 3.49.0, MIT), compiled into the app, so they work
offline. Tauri's `protocol-asset` feature adds `http-range` 0.1.6 (MIT) for
range requests on asset URLs. Car pictures are decoded from the player's own
installation into their data folder; none is shipped or committed here.
