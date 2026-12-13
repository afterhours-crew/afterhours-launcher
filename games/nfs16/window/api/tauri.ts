// Thin wrappers over this game's backend commands (games/nfs16/backend) and
// the events it sends. Outside Tauri (plain `vite dev` in a browser) every
// call rejects with a clear message, so the screens still render for styling
// work.

import type {
  Activity,
  BackupReport,
  CliResult,
  CloseAction,
  Folder,
  GameInfo,
  ModsReport,
  OutputLine,
  Preflight,
  Recorded,
  RemoteServer,
  ServerCheck,
  ServerHealth,
  Servers,
  SessionAction,
  SessionFileText,
  Settings,
  Status,
} from "./types";
import { gameInvoke, inTauri, onEvent, type Unlisten } from "$lib/api/tauri";
import { readStatusReport } from "../state/status";

/** This game's backend plugin (games/nfs16/backend). */
const invoke = gameInvoke("nfs16");

export const api = {
  getSettings: () => invoke<Settings>("get_settings"),
  saveSettings: (settings: Settings) => invoke<Settings>("save_settings", { settings }),
  /**
   * Use the server on another PC (its API is asked first, with that token),
   * or this PC's own again with `null`.
   */
  setServer: (server: RemoteServer | null) => invoke<Settings>("set_server", { server }),
  /** Let your other PCs use this PC's server, from its next start. */
  setSharing: (enabled: boolean) => invoke<Settings>("set_sharing", { enabled }),
  /** Your servers (src-tauri/src/servers.rs): the list and which is in use. */
  serversList: () => invoke<Servers>("servers_list"),
  /** Look at a pairing code before saving it: what answers there. */
  serverCheck: (pairing: string) => invoke<ServerCheck>("server_check", { pairing }),
  /** Save a server from its pairing code (checked first); use it when `useNow`. */
  serverAdd: (name: string, pairing: string, useNow: boolean) =>
    invoke<Servers>("server_add", { name, pairing, useNow }),
  /** Use a saved server by id, or this PC's own with `null`. */
  serverUse: (id: string | null) => invoke<Servers>("server_use", { id }),
  serverRename: (id: string, name: string) => invoke<Servers>("server_rename", { id, name }),
  serverForget: (id: string) => invoke<Servers>("server_forget", { id }),
  /** A new pairing code for a saved server whose token changed. */
  serverSetToken: (id: string, pairing: string) =>
    invoke<Servers>("server_set_token", { id, pairing }),
  /** Check every saved server at once, two seconds each. */
  serversHealth: () => invoke<ServerHealth[]>("servers_health"),
  setCloseAction: (action: CloseAction) => invoke<Servers>("set_close_action", { action }),
  /** The answer to "Keep your server running?" on close. */
  closeDecision: (keep: boolean, remember: boolean) =>
    invoke<void>("close_decision", { keep, remember }),
  /** The launcher's log of one server (`null`: this PC's own), newest last. */
  connectionLog: (id: string | null) => invoke<string>("connection_log", { id }),
  detectGameDirs: () => invoke<string[]>("detect_game_dirs"),
  /** The game executable's own icon: `.ico` or PNG file bytes. */
  gameIcon: () => invoke<ArrayBuffer>("game_icon"),
  /** The game's Frosty mod packs and mod files (src-tauri/src/mods.rs); only read. */
  gameMods: () => invoke<ModsReport>("game_mods"),
  /** One mod file's screenshots as `data:` addresses. */
  modScreenshots: (file: string) => invoke<string[]>("mod_screenshots", { file }),
  runCheck: () => invoke<CliResult>("run_check"),
  sessionStatus: () => invoke<CliResult>("session_status"),
  /**
   * Start a session. `api` (capability `api`) has it report through the
   * session API, else `events` (capability `events`) asks for the JSON
   * event stream.
   */
  startSession: (action: SessionAction, events: boolean, api: boolean, attempt?: string) =>
    invoke<string | null>("start_session", { action, events, api, attempt }),
  /** Follow a session already running, through its API; whether one is followed. */
  connectSession: () => invoke<boolean>("connect_session"),
  stopSession: (attempt?: string) => invoke<CliResult>("stop_session", { attempt }),
  /** `play --json`: start the game in the running `serve` session. */
  playGame: (attempt?: string) => invoke<CliResult>("play_game", { attempt }),
  /** `car-images --json`: decode each car's pictures into the data folder. */
  carImages: () => invoke<CliResult>("car_images"),
  /** `map-images --json`: decode the game's world map into the data folder. */
  mapImages: () => invoke<CliResult>("map_images"),
  /**
   * `settings --json`, or the followed session API's `/v1/settings`: read the
   * traffic and rival amounts, or save one of them.
   */
  worldSettings: (traffic: number | null = null, rivals: string | null = null) =>
    invoke<CliResult>("world_settings", { traffic, rivals }),
  manageSave: (
    action: "open" | "copy" | "restore" | "reset",
    accountId: string,
    saveFile: string,
    generation: number,
    destination?: string,
  ) =>
    invoke<string | null>("manage_save", { action, accountId, saveFile, generation, destination }),
  recorded: () => invoke<Recorded>("recorded"),
  openFolder: (which: Folder) => invoke<void>("open_folder", { which }),
  sessionActivity: () => invoke<Activity>("session_activity"),
  backupSaves: (from: string, to: string) => invoke<BackupReport>("backup_saves", { from, to }),
  /** The game's server and folders on this PC. */
  info: () => invoke<GameInfo>("info"),
  /** Look for a release of the server newer than the one in use. */
  /**
   * `profile --json` for the active save (the followed session API's
   * `/v1/profile`), or the account named.
   */
  profile: (accountId: string | null = null) => invoke<CliResult>("profile", { accountId }),
  story: () => invoke<CliResult>("story"),
  /** `starter`: the first car picked from an earlier preview's `starters`. */
  storyPreview: (
    accountId: string,
    target: string,
    starter: string | null = null,
    restart = false,
  ) => invoke<CliResult>("story_preview", { accountId, target, starter, restart }),
  storyApply: (
    accountId: string,
    target: string,
    expectedGeneration: string,
    planId: string,
    starter: string | null = null,
    restart = false,
  ) =>
    invoke<CliResult>("story_apply", {
      accountId,
      target,
      expectedGeneration,
      planId,
      starter,
      restart,
    }),
  profileList: () => invoke<CliResult>("profile_list"),
  sessions: () => invoke<CliResult>("sessions"),
  sessionFile: (id: string, name: string) => invoke<SessionFileText>("session_file", { id, name }),
  exportSession: (id: string, destination: string, dumps: boolean) =>
    invoke<string>("export_session", { id, destination, dumps }),
  openSessionFolder: (id: string) => invoke<void>("open_session_folder", { id }),
};

export async function onSessionEvents(handlers: {
  output: (line: OutputLine) => void;
  status: (result: CliResult) => void;
  /** A `map-feed` record of the session's event stream, unchecked. */
  mapFeed: (event: unknown) => void;
  exit: (info: { action: SessionAction; code: number | null; attempt?: string }) => void;
  closeBlocked: () => void;
  /** Closing: the launcher's own server is stopping first. */
  closing: () => void;
  /** The server did not stop in time; the window stays open. */
  closeFailed: (message: string) => void;
  /** Closing while the shared server runs: keep it running, or stop it? */
  closeAsk: () => void;
  /** Picking another server: this PC's own is being stopped first. */
  serverSwitching: (message: string) => void;
  /** A session ended refused or failed: the program's one line saying why. */
  refused: (message: string, attempt?: string, session?: string) => void;
}): Promise<Unlisten> {
  if (!inTauri) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const stops = await Promise.all([
    listen<OutputLine>("session-output", (e) => handlers.output(e.payload)),
    listen<CliResult>("session-status", (e) => handlers.status(e.payload)),
    listen<unknown>("map-feed", (e) => handlers.mapFeed(e.payload)),
    listen<{ action: SessionAction; code: number | null; attempt?: string }>("session-exit", (e) =>
      handlers.exit(e.payload),
    ),
    listen("close-blocked", () => handlers.closeBlocked()),
    listen("closing", () => handlers.closing()),
    listen<string>("close-failed", (e) => handlers.closeFailed(e.payload)),
    listen("close-ask", () => handlers.closeAsk()),
    listen<string>("server-switching", (e) => handlers.serverSwitching(e.payload)),
    listen<{ message: string; attempt?: string; session?: string }>(
      "session-refused",
      ({ payload }) => handlers.refused(payload.message, payload.attempt, payload.session),
    ),
  ]);
  return () => stops.forEach((stop) => stop());
}

/**
 * The session in a `status --json` result, normalised from either contract
 * (v0.3.0 or v1) by `readStatusReport`, so a pin bump does not silently
 * lose the session.
 */
export function statusFromResult(result: CliResult): Status | null {
  return result.kind === "ok" ? readStatusReport(result.value) : null;
}

export function preflightFromResult(result: CliResult): Preflight | null {
  return result.kind === "ok" ? (result.value as Preflight) : null;
}
