# Game modules

The launcher is a shell plus one module per game. A game owns everything
about itself: its screens, its hub, its settings, its backend code and its
server. The shell knows no game by name.

Game modules record launches and failures through the shared [diagnostics contract](DIAGNOSTICS.md).

For folder buttons, the view sends a destination such as a component ID or session ID. The backend resolves and validates that destination inside the closure passed to `crate::folders::open`. The shell runs the closure on a worker and handles the file manager and diagnostics for every caller.

## The one entry point

`games/games.json` lists the games this launcher is built with, and for
each game its components: the parts of it that are published and updated on
their own, such as its server.

```json
{
  "games": [
    {
      "id": "nfs16",
      "discord": "1565749588378259597",
      "components": [
        {
          "id": "server",
          "name": "Server",
          "releases": "https://api.github.com/repos/afterhours-crew/afterhours-2015/releases/latest",
          "public_key": "dW50cnVzdGVk…"
        }
      ]
    }
  ]
}
```

A component says where its releases are described (`releases`: the whole
address of its latest release, as GitHub's `releases/latest` answers it)
and the minisign public key its own updates must be signed with
(`public_key`). `null` means it has no updates of its own yet and only ever
arrives with the launcher; the field is always written out. The address is
https, or plain http to this PC only (`127.0.0.1`, `localhost`, `[::1]`),
for a local host. Its files and its page are found from what that address
answers, so the launcher names no host of its own: another host that
answers the same way needs only its address here. A game that bundles a
server lists it as the component `server`; its pin says which release is
bundled, and the address where its own updates come from.

A game names the Discord application its presence shows as (`discord`,
its id as a string; `null` for no presence). What it shows is the game's
own; the launcher keeps games' presences apart, and one switch lets them all
share ([DISCORD.md](DISCORD.md)).

The file is read where it is: the backend's build reads it, and the
window's registry imports it. Nothing copies what it says.

Everything else that has to know the list is derived from it by
`pnpm games` and committed, as the design tokens and the generated types
are. `pnpm games --check` (part of the checks before pushing, and of CI)
fails when a derived file is stale; so does a test.

| Derived file                        | What it holds                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------ |
| `src/lib/games/registry.ts`         | The window's imports of each game's module                                     |
| `src-tauri/src/games.rs`            | The backend's game modules and their registration                              |
| `src-tauri/tests/games.rs`          | The tests each game runs against the built launcher                            |
| `src-tauri/capabilities/games.json` | The window may call each game's backend and open its components' release pages |
| `src-tauri/tauri.windows.conf.json` | Each game's server files in the installer                                      |

To take a game out: remove its id from `games/games.json` and run
`pnpm games`. Its folder can stay or go; nothing else refers to it.

To add one: make its folder (below), add its id to the list, run
`pnpm games`.

## A game's folder

```
games/<id>/
  game.json           what the build has to know: the server's file name
                      beside the launcher and the notices that ship with it
  server-pin.json     the server release this game bundles
  schemas/            that server's JSON schemas
  contract/           the check that the pinned server prints what the
                      schemas say (`pnpm contract` runs each game's)
  window/             the game's screens and logic (Svelte, TypeScript)
    index.ts          exports `game`, a GameModule
  backend/            the game's backend (Rust)
    mod.rs            exports `ID`, `plugin()` and `entry()`
    tests/mod.rs      its tests of the built launcher, if it has some
```

A game without a server of its own leaves `server` out of `game.json` and
has no pin, schemas or contract check.

Installed, and in the no-install ZIP, a game's files sit in the same shape
beside the launcher:

```
<launcher folder>/
  Afterhours2015Launcher.exe
```

No game's server ships with the launcher: a game's setup downloads it into
the launcher's folder (below). Earlier launchers shipped it beside
themselves, in `games/<id>/server/`, or as `Afterhours.exe` (v0.5.0) or
`Afterhours2015Server.exe` with its notices in `afterhours-server/`. On its
first start a launcher takes such a copy over into its folder, once it can
tell which release it is (its `build-info.json` records this very program,
or it is the pinned release's program), and removes it; one it cannot tell
stays and still runs until a download replaces it.

## Where the launcher keeps things

The installed executable and the portable executable use the same layout.

```text
<launcher folder>/
  Afterhours2015Launcher.exe
  AfterhoursData/
    profiles.json                      identities, portraits and selected profile
    game-saves.json                    game and profile bindings with relative paths
    settings.json, window.json         preferences and window position
    games/<id>/<component>/<tag>/      shared component versions and notices
    games/<id>/data/                   first profile's persistent game data
    profiles/<id>/games/<game>/data/   additional profiles' persistent game data
    diagnostics/, support-reports/     local logs and support exports
    EBWebView/                         Windows webview state
```

The shell sets Tauri's config and local data root before plugins and windows start.
The updater uses the installed/portable marker independently. The selected game
installation is an input to its adapter. Game setup never selects an install
because the launcher happens to be next to its executable.

**Adding a game.** Export a `Storage` adapter implementing `home::GameStorageAdapter`.
`pnpm games` registers it. Its `import` method receives the old distribution's
homes, the profile ID, the staged settings file, any prior save assignment, and
a shell-owned destination. A game with no earlier data returns success. A game
with legacy data identifies its owned files, holds its writer lock while copying,
and checks the assigned identity. It can declare its former profile data
subdirectory so the generic copier leaves those files to the adapter.

The shell serializes the first import and publishes one completed directory. A
failed import can be retried from the old copy. Once present, the portable
directory takes precedence over any local profile or component history on another PC.
To use the data at runtime, obtain `for_game(app, ID)?.data_directory` on startup.
Pass that path to the backend for reads, writes, backups and sessions. Save only
user selections such as the installed game location. The shell resolves the
absolute path for each run.

## What the shell provides, and what a game may use

The shell is `src/` and `src-tauri/src/`: the console kit
(`src/lib/console`), the home row, the game page frame, the router, the
launcher's own settings and its updater. A game imports the kit and the
shell's services through `$lib/…`, and its own files by relative path.

The rule runs one way: **a game may import the shell; the shell never
imports a game**, except through the generated registries. One game never
imports another, and the shell's files name no game.
`src/lib/games/boundary.test.ts` checks all three.

## The window: GameModule

`src/lib/games/module.ts` defines what a game gives the shell:

- who it is: id, name, letters for its tile, place, blurb, colour, art, cover;
- whether it is added and whether its game folder is still there;
- its sections (the game page's side menu), each with its screen and, where
  it has some, its pages;
- its hub, its numbers on the home, its setup screen;
- Play: a label, whether it can run now, and what running it does;
- what it has to say (its notifications and prompts), and its rows on the
  launcher's Settings;
- what an update of its server must know (whether it may install now,
  and the copy of the saves made first);
- its components on this PC: the version of each in use.

## Downloads and a component's own updates

A game's component (its server) is not shipped with the launcher. The game's
setup downloads its first release ("Get the server", before anything else),
and it updates on its own after that. A game set up before, with no server
the launcher could take over, shows "Server needed to play" above Play and
in Downloads, with Download. A component needs a `public_key` in
`games/games.json`: without one it is never downloaded.

**What is taken** (`src-tauri/src/components.rs`). The latest release its
`releases` address describes, downloaded from the addresses its assets
name, and only when all of this holds; anything else is an error that
changes nothing:

- its `SHA256SUMS.txt` carries a minisign signature
  (`SHA256SUMS.txt.minisig`) made with the component's key;
- its archive has the SHA-256 those sums list;
- the program inside has the SHA-256 the archive's own `build-info.json`
  records, which also names this release and a clean source tree;
- it is newer than the version in use (any release, while none is
  installed). Nothing ever goes back to an older release on its own.

A release that passed is unpacked in the component's store
(`<launcher folder>/AfterhoursData/games/<id>/<component>/<tag>/`) and used once it is made the
active one. The release in use before stays beside it: a switch whose new
release does not start goes back to it. Older ones are removed.

**When** (`src/lib/state/components.svelte.ts`). The launcher looks for
component updates in the background as it does for its own (shortly after
it opens, then every six hours; never with updates Off). With Ask Me an
update is offered; with Automatic it is installed when nothing is played.

**How** (`src/lib/state/componentflow.ts`). Download and check; make sure no
game runs (the game stops a server that only hosts, and starts it again
afterwards); copy the saves; switch; take it into use. If the new release
does not start, the one from before is used again. An update that has to
wait keeps its download.

**Where it shows.** The icon in the middle of the top row appears, with its
dot, only while an update can be had or is under way, and opens Downloads
(`src/lib/components/Downloads.svelte`; its rows are in
`src/lib/state/downloads.ts`): the launcher and each game's components, a
press to update, a bar under a row while it downloads, and the release's
notes. A release's page opens only when its check named it, and the
launcher opens it itself (`open_release_page`). A game's hub shows the same
for its own components above Play
(`src/lib/components/UpdateStrip.svelte`), with Update and Details. The keys
and a controller reach the icon with Up from a screen's top edge
(`data-nav-top`, `src/lib/console/focus.ts`).

**Settings → Components** lists each game's components on this PC: the
version in use and whether a newer one is out, how it came (downloaded and
checked, taken over from an earlier launcher, or a development build), when,
the key its releases are signed with, where they come from, the version kept
to go back to (with Go Back) and its folder; then the game's own rows about
it (`GameModule.componentDetails`; Need for Speed's server says what it reports
and its capabilities).

**What a component's publisher has to do.** Publish releases with the
archive and `SHA256SUMS.txt` as now, and add `SHA256SUMS.txt.minisig`, a
minisign signature of the sums (`minisign -S`, or `tauri signer sign` and
the base64 it writes decoded). The public half goes in `games/games.json`
as the component's `public_key`, as one base64 line or as Tauri writes it.
The secret key never enters this repository. The server signs each release
this way (its `tools/Sign-ReleaseSums.ps1`).

**Watching it happen on this PC.** `scripts/dev/update-host.mjs` serves a
folder over http on 127.0.0.1, throttled like a remote host. Put a
component's releases there, point its `releases` at the host, and build:
nothing else changes.

**In the browser preview**, `?sample&update` makes up a newer release and
"downloads" it over a few seconds, to look at all of this without one.

## The component API

A game's components are installed and kept by the launcher, for every game
the same way, from what the game declares. The behaviour is specified in
`specs/components/game-components.feature` (GUI-CMP); this is the contract
that behaviour rests on. `src/lib/games/boundary.test.ts` fails when a game
steps outside it.

**What the game declares**

| Where                                 | What                                                                                                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `games/games.json`                    | each component: `id`, `name`, `releases` (the address of its latest release), `public_key`                                                               |
| backend, at plugin setup              | `crate::components::registry::register(app, ID, Package, Hooks)` once per listed component                                                               |
| `Package`                             | how its release is packed: `asset` (the ZIP), `executable` (the program in it), `file` (its name once installed), `notices` (files kept beside it)       |
| `Hooks::may_replace`                  | whether it may be replaced now (no session uses it); why not, when not                                                                                   |
| `Hooks::legacy`                       | copies installed some other way, to take over at start (`Legacy`: program, notice folders, what to remove, empty folders to tidy, the release it may be) |
| `Hooks::running`                      | what runs as it now, when the game knows (an earlier copy, a development build)                                                                          |
| window, `GameModule.updates`          | `prepare`/`gate` (stop what only hosts; say whether it may be replaced), `backup` (copy saves), `settle` (take it into use; a problem with it)           |
| window, `GameModule.componentDetails` | the game's own rows about a component on Settings → Components                                                                                           |
| window, setup                         | `<ComponentsStep game={ID} bind:done />` as a step of the game's setup                                                                                   |

**What the launcher does with it, for every component**

- Backend (`src-tauri/src/components.rs`, `components/registry.rs`): the
  store at `<launcher folder>/AfterhoursData/games/<game>/<component>/`, taking over
  earlier copies, and the commands `components_installed`, `component_info`,
  `component_check`, `component_download` (progress as `component-progress`
  events), `component_activate` and `component_revert` (both refused while
  `may_replace` says no), `component_open_folder`. A game defines no
  component commands of its own and never calls the store's functions.
- Window (`src/lib/api/components.ts`, `src/lib/state/components.svelte.ts`):
  what is installed, background checks (missing components even with
  updates Off), one download per component whichever place starts it, the
  update flow (`componentflow.ts`), going back, and every place that shows
  it: Downloads, the hub strip above Play, Settings → Components and the
  setup step.

A game reaches its own component's program through
`registry::active(ID, id)`; nothing else of the store is a game's.

## The backend: one plugin per game

Each game's backend is a Tauri plugin named after its id, so the window
calls `plugin:<id>|<command>`. The plugin keeps its own state, handles the
window's close request for its own server, and owns its slice of the
settings. The build gives the plugin permission for exactly the commands in
its `tauri::generate_handler![…]` list, and hands it the release it pins as
`GAME_<ID>_SERVER_REPOSITORY`, `_TAG`, `_SHA256` and `_FILE`.

Command names share one name space across the launcher's crate, so a
command of the launcher's core and one of a game cannot have the same Rust
function name; the core's own say whose they are (`launcher_settings`).

`settings.json` keeps the launcher's own settings at the top and each
game's under `games.<id>`. A settings file from before game modules is read
as Need for Speed's and rewritten in the new shape the next time that game
saves; nothing is lost in between.

## Launcher profile API

The shell owns local identities, their portraits and the active selection. A game starts
after the player has an active profile. It can read that identity anywhere in its window module:

```ts
import { activeProfile } from "$lib/games/profile";

const player = activeProfile(); // { id, name, picture, image? }, or null before onboarding
```

`picture` is the palette key. `image`, when present, holds a locally stored PNG thumbnail
suitable for the kit's `Avatar` component. A module can expose read-only rows on the
player's Games tab through `GameModule.profileDetails`. Each row supplies a label and
value. Set `path: true` for a file or directory. The game resolves its own paths and
identifies saves held by a remote server.

A game can publish `profileLinks` with a label, section and optional sub-page.
The shell opens those registered destinations from **Profile → Games**. Back
returns to that tab. Need for Speed links to its Driver Overview.

### Identity and save ownership

The shell owns the chosen profile, its stable numeric ID, its current display name and picture, and one local save assignment per registered game. The game owns its native save format, its fresh state, and the conversion from launcher identity to its character. Use the registered game ID and the profile bound to the calling launcher instance. Two people may have the same display name.

Use `activeProfile()` in a Svelte derived value. On the backend implement `crate::profiles::GameProfileAdapter` for the game's settings type, then call `settings.active_player(app)?` at the point of use. Keep only game preferences in settings. NFS truncates the current name to its wire limits and materialises a profile-local name and 256×256 PNG for the local server. A later connection picks up edits. A remote game obtains its identity from the chosen host.

`crate::profiles::for_game(app, ID)?` provides the game's settings and profile-local directory. `crate::profiles::saves::resolve(app, ID, provision, inspect)` returns an optional `SaveTarget { id, directory, initialized }`. Pass `false` for inspection and `true` when starting or setting up a local game. The callback receives the current data directory and the assigned ID, if any. Report the exact existing save, absence, or an actionable error. For migration only, a game may return its verified legacy selection when there is no assignment. An ambiguous legacy directory requires recovery. The registry rejects an already claimed directory or career and publishes new reservations atomically before initialisation. Retry a reservation using the same ID. A missing previously initialised career requires recovery.

Pass the target explicitly to every operation that reads, starts or changes the game. Creation is permitted only for an uninitialised reservation. An adapter may represent the ID in its own save format. The server validates the assignment and owns all game-specific rules, including the writer lock and the transaction that replaces progress. The shell can be closed while the game runs.

### Saved data actions

Expose `GameModule.savedData` for a local save. Its `GameSaveData` supplies the player's display name, a selection token that changes with the save revision, an optional reason controls are read-only, and `openFolder`, `saveCopy`, `chooseCopy`, `restoreCopy`, and `resetProgress`. Return `null` when local management is unavailable. Use `profileLinks` for game-specific details. Both the Games tab and in-game profile use the same controls.

Open reveals the selected save's folder. Copy creates a self-contained snapshot. Restore lets the player choose a copy and shows its source in the confirmation. The backend accepts only a validated copy for the assigned career. Reset installs the game's full starting progress under that same identity. For either replacement, confirm the player and game, acquire exclusive ownership, recheck the displayed revision, create a recoverable copy, and commit all progression together. Return the recovery location and refresh the view. The NFS adapter accepts its 0.6.3 standalone backup folders. A launcher-owned private idle host can release its writer for maintenance. The game starts that host again afterwards, whether the change was made or refused. Active games and shared or foreign hosts require the player to resolve the conflict.

The first identity inherits existing game settings and imported progress. The storage
adapter imports any legacy data before that profile is opened.
Only the game that predates module support passes `true` to read old top-level settings.
Additional identities get distinct storage for every game. Removing an identity retires
its ID and keeps its files on disk. Components, launcher updates and consent remain shared.

A game that owns a running session implements `GameModule.beforeProfileSwitch()`. It can
reject a switch with a message or finish work before returning. When the switch does not
happen after all (another game refused it, or the registry could not be saved), the shell calls
`resumeProfile()` so the game takes back into use what it released. Once the registry saves
the new selection, the launcher reopens with the new profile. In-flight backend commands
stay bound to the profile that started them.

### Session evidence

The game adapter records the identity and build used at session start. It reports observed game exits independently of host status. The NFS supervisor uses the server version or a development build digest followed by the UTC start time and run ID for storage. Legacy runs keep their existing paths. A missing historical fact appears as unknown.

For a selected-run export the backend resolves the chosen ID within this profile's data directory, reads only the game's approved evidence files, and passes the result to the shell's `support::selected_archive` ZIP writer. The NFS export includes session facts and redacted log timelines, including retained stderr rotations. The manifest carries the server digest and launcher version when known. Windows fault details require a matching process, executable, exception and time window. Memory dumps need consent for each export.

## Servers

Each game pins a server release in `games/<id>/server-pin.json` (moved only
by `scripts/server-pin.mjs bump`, with `--game <id>` once there are
several): the release its window's types and contract check are made from,
and that a copy shipped by an earlier launcher is recognised as. The pin is
not shipped. The update manifest still names each game's pinned server under
`games.<id>.server`, because launchers before 0.6 offer an update only when
it names one no older than theirs; newer launchers ship no server and do not
act on it.

One thing still follows a single server: the release notes
(`scripts/release`) name the server of the first listed game that has one. A second game with its own server needs its
releases named in the notes as well; that wording is best settled when that
server exists.
