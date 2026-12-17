// This game's live state: its settings, what its bundled server is, the
// current session status and the session console.

import { inTauri, type Unlisten } from "$lib/api/tauri";
import { api, onSessionEvents, statusFromResult } from "../api/tauri";
import type {
  GameInfo,
  MapFeed,
  OutputLine,
  RemoteServer,
  SessionAction,
  Settings,
  Status,
} from "../api/types";
import { emptySettings } from "../api/types";
import { LaunchAttempt } from "./attempt";
import { hasCapability } from "./capabilities";
import { isLive } from "./launchbar";
import { feedSurvives, takeFeed } from "./mapfeed";
import { sampleMode } from "$lib/state/preview";
import { launcher } from "$lib/state/launcher.svelte";
import { sampleFeed, sampleInfo, sampleMapFeed, sampleStatus } from "./preview";
import { explainRefusal, type Refusal } from "./refusals";

export const MAX_CONSOLE_LINES = 400;

/** How long Restart with game waits for the serve session to end. */
export const RESTART_WAIT_MS = 30_000;

function message(e: unknown): string {
  return String(e instanceof Error ? e.message : e);
}

export class Session {
  settings = $state<Settings>(emptySettings());
  info = $state<GameInfo | null>(null);
  status = $state<Status | null>(null);
  running = $state(false);
  /** The newest lines, at most MAX_CONSOLE_LINES. */
  console = $state<OutputLine[]>([]);
  /** Lines received since the console was last cleared, trimmed ones included. */
  received = $state(0);
  error = $state<string | null>(null);
  /** Why the last session or Play did not start, explained (refusals.ts). */
  refusal = $state<Refusal | null>(null);
  loaded = $state(false);
  /** The window refused to close because its session still runs. */
  closeBlocked = $state(false);
  /** Closing: the launcher's own server is stopping, then the window closes. */
  closing = $state(false);
  /** The window follows a session it did not start, through its API. */
  adopted = $state(false);
  /** Restart with game is stopping the serve session before it starts again. */
  restarting = $state(false);
  /** Closing while the shared server runs: the window asks what to do. */
  closeAsk = $state(false);
  /** Picking another server: this PC's own is being stopped first. */
  switching = $state<string | null>(null);
  /** When this window started its session; `null` for one started elsewhere. */
  startedAt = $state<Date | null>(null);
  /**
   * The newest `map-feed` event of the window's session: where the cars
   * are. `null` without one, after a frame with no world session, and once
   * the session leaves `ready` or ends.
   */
  mapFeed = $state.raw<MapFeed | null>(null);
  /**
   * "Hide my user name": copied paths and summaries show %USERNAME%
   * instead. On by default, for this run of the launcher.
   */
  hideUserName = $state(true);
  /** What copy actions need to hide the user name. */
  get privacy(): { on: boolean; userName: string | null } {
    return { on: this.hideUserName, userName: launcher.info?.user_name ?? null };
  }

  private attempt: LaunchAttempt | null = null;
  private sessionPack: string | null | undefined;
  private packSession: string | undefined;
  private awaitingSession = false;

  private begin(action: "play" | "start" | "restart") {
    if (this.attempt && !this.attempt.done) {
      this.attempt.event("launch.superseded", {}, "cancelled");
      this.attempt.finish();
    }
    const remote = this.settings.server !== null;
    const reuse = action === "play" && !remote;
    const effective =
      reuse && this.status && this.packSession === this.status.id ? this.sessionPack : undefined;
    this.attempt = new LaunchAttempt(
      this.status?.id,
      reuse,
      {
        stage: action,
        requestedProfile: this.settings.mod_pack ?? undefined,
        effectiveProfile: effective ?? undefined,
        profileKnown: effective !== undefined,
        server: remote ? "remote" : "local",
        serverVersion: this.info?.server.in_use_tag ?? undefined,
        reason: reuse ? (this.adopted ? "adopted session" : "existing session") : "new session",
      },
      reuse && this.status?.game_running ? (this.status.game_pid ?? null) : undefined,
    );
    return this.attempt;
  }

  private unlisten: Unlisten | null = null;

  /** The bundled (or, in development, overridden) server was found. */
  get serverReady(): boolean {
    return this.info?.server.path != null;
  }

  /** Tag of the server release this launcher is built against (server-pin.json). */
  get serverTag(): string | null {
    return this.info?.server.pinned_tag ?? null;
  }

  /**
   * Stop the session so the server can be replaced, and wait until it has
   * ended; whether it has. With no session there is nothing to stop.
   */
  async stopForUpdate(): Promise<boolean> {
    if (!this.running && !isLive(this.status?.state)) return true;
    await this.stop();
    if (this.error) return false;
    return this.ended(RESTART_WAIT_MS);
  }

  async load(): Promise<void> {
    if (!inTauri) {
      if (sampleMode) {
        this.info = await sampleInfo();
        // `?sample&hosting`: a serve session this window started.
        this.status = await sampleStatus();
        this.running = this.status !== null;
        if (this.running) this.startedAt = new Date(Date.now() - 4 * 60_000);
        // `?sample&refused`: the last start was refused because the EA app ran.
        if (new URLSearchParams(window.location.search).has("refused")) {
          this.refusal = explainRefusal(
            "Close the existing EADesktop process before starting Afterhours.",
          );
        }
        // `?sample&feed`: server lines keep arriving, for the live log panels.
        void sampleFeed((line) => this.receive(line));
        // `?sample`: cars drive around the sample map, for the Map's markers.
        void sampleMapFeed((event) => this.receiveMapFeed(event));
      }
      this.loaded = true;
      return;
    }
    try {
      this.unlisten ??= await onSessionEvents({
        output: (line) => this.receive(line),
        status: (result) => this.setStatus(statusFromResult(result)),
        mapFeed: (event) => this.receiveMapFeed(event),
        exit: ({ code, attempt }) => {
          if (code && attempt && this.attempt?.id === attempt)
            this.attempt.fail("server child", "Nonzero exit", code);
          this.running = false;
          this.closeBlocked = false;
          this.mapFeed = null;
        },
        closeBlocked: () => {
          this.closeBlocked = true;
        },
        closing: () => {
          this.closing = true;
        },
        closeFailed: (message) => {
          this.closing = false;
          this.error = message;
        },
        closeAsk: () => {
          this.closeAsk = true;
        },
        serverSwitching: (message) => {
          this.switching = message;
        },
        refused: (message, origin, session) => {
          this.refusal = explainRefusal(message);
          if (this.attempt?.matches(origin, session))
            this.attempt.fail("server refusal", this.refusal.title);
        },
      });
      this.settings = await api.getSettings();
      this.info = await api.info();
      if (this.serverReady) {
        this.setStatus(statusFromResult(await api.sessionStatus()));
        // A session still running (an earlier window closed or crashed):
        // follow it through its API, as any server.
        if (hasCapability(this.info.server, "api") && isLive(this.status?.state)) {
          this.adopted = await api.connectSession();
        } else if (this.hostsOnOpen()) {
          // Your server runs while the launcher is open, reached through its
          // API like any other: World, Profile and Play need it.
          await this.start("serve");
        }
      }
      this.error = null;
    } catch (e) {
      this.error = message(e);
    } finally {
      this.loaded = true;
    }
  }

  async refreshInfo(): Promise<void> {
    try {
      this.info = await api.info();
    } catch (e) {
      this.error = message(e);
    }
  }

  /**
   * Use the server on another PC (checked first), or this PC's own again
   * with `null`; then follow the chosen one when a session runs there.
   */
  async useServer(server: RemoteServer | null): Promise<void> {
    this.settings = await api.setServer(server);
    await this.refreshServer();
  }

  /**
   * The server in use changed (the Server screen picked one): read the
   * settings again, follow the new server's session when one runs, and
   * start this PC's own server when it is the one in use and is off.
   */
  async refreshServer(): Promise<void> {
    this.packSession = undefined;
    this.awaitingSession = false;
    this.switching = null;
    if (!inTauri) return;
    this.settings = await api.getSettings();
    this.adopted = false;
    this.console = [];
    this.received = 0;
    this.mapFeed = null;
    this.setStatus(statusFromResult(await api.sessionStatus()));
    if (this.info && hasCapability(this.info.server, "api") && isLive(this.status?.state)) {
      this.adopted = await api.connectSession();
    } else if (!this.running && this.hostsOnOpen()) {
      await this.start("serve");
    }
  }

  /**
   * Host again after something stopped this PC's own server for a moment
   * (a save copied or replaced, a profile switch that did not happen). A
   * server that kept running is left alone.
   */
  async resumeHost(): Promise<void> {
    if (!inTauri || !this.hostsOnOpen()) return;
    this.setStatus(statusFromResult(await api.sessionStatus()));
    if (isLive(this.status?.state)) return;
    // The record says it ended; its process follows within moments.
    if (!(await this.ended(RESTART_WAIT_MS))) return;
    await this.start("serve");
  }

  /** Whether opening the launcher starts this PC's own server. */
  private hostsOnOpen(): boolean {
    const game = this.settings.game_dir;
    return (
      this.settings.first_run_done &&
      Boolean(game) &&
      this.settings.server === null &&
      hasCapability(this.info?.server, "api")
    );
  }

  async save(patch: Partial<Settings>): Promise<void> {
    if (!inTauri) {
      // The browser preview keeps settings for this page only.
      this.settings = { ...this.settings, ...patch };
      return;
    }
    this.settings = await api.saveSettings({ ...this.settings, ...patch });
  }

  async start(action: SessionAction, restartAttempt?: LaunchAttempt): Promise<void> {
    const attempt = restartAttempt ?? (action === "start" ? this.begin("start") : null);
    this.error = null;
    this.refusal = null;
    this.console = [];
    this.received = 0;
    this.mapFeed = null;
    try {
      // The session API, else the event stream: map positions come with either.
      const server = this.info?.server;
      const previousSession = this.status?.id;
      const applied = await api.startSession(
        action,
        hasCapability(server, "events"),
        hasCapability(server, "api"),
        attempt?.id,
      );
      this.sessionPack = applied;
      this.packSession =
        this.status && this.status.id !== previousSession && isLive(this.status.state)
          ? this.status.id
          : undefined;
      this.awaitingSession = this.packSession === undefined;
      attempt?.applied(this.sessionPack);
      attempt?.event("launch.accepted", { stage: "server child started" }, "accepted");
      this.adopted = false;
      this.running = true;
      this.startedAt = new Date();
      // The notice about a changed server ends with the first start on it.
      const tag = this.serverTag;
      if (tag && this.settings.last_server_tag !== tag) {
        try {
          await this.save({ last_server_tag: tag });
        } catch (e) {
          this.error = message(e);
          attempt?.event("settings.writefailed", { stage: "server version" });
        }
      }
    } catch (e) {
      attempt?.fail("start", explainRefusal(message(e)).title);
      this.error = message(e);
    }
  }

  /**
   * Start the game in the running `serve` session (`play`). The session
   * goes on: the game's progress arrives as its output and statuses, and
   * when the game closes the session is hosting again.
   */
  async play(): Promise<void> {
    const attempt = this.begin("play");
    this.error = null;
    this.refusal = null;
    try {
      const result = await api.playGame(attempt.id);
      if (result.kind === "error") {
        this.refusal = explainRefusal(result.message);
        attempt.fail("play", this.refusal.title, result.exit);
      } else {
        const value = result.value;
        if (value && typeof value === "object" && "effectiveProfile" in value) {
          if (value.effectiveProfile === null) attempt.applied(null);
          else if (typeof value.effectiveProfile === "string")
            attempt.applied(value.effectiveProfile);
        }
        attempt.event("launch.accepted", { stage: "play request" }, "accepted");
      }
    } catch (e) {
      attempt.fail("play command", explainRefusal(message(e)).title);
      this.error = message(e);
    }
  }

  /**
   * For servers without `play`: stop the serve session, wait until it has
   * ended, then `start` the server with the game.
   */
  async restartWithGame(): Promise<void> {
    if (this.restarting) return;
    const attempt = this.begin("restart");
    this.restarting = true;
    this.error = null;
    try {
      attempt.event("restart.stopping");
      await this.stop(attempt.id);
      if (this.error) {
        attempt.fail("stop", explainRefusal(this.error).title);
        return;
      }
      if (!(await this.ended(RESTART_WAIT_MS))) {
        attempt.fail("stop", "Timed out waiting for server exit");
        this.error = "The server did not stop in time, so the game was not started.";
        return;
      }
      attempt.event("restart.stopped");
      await this.start("start", attempt);
    } finally {
      this.restarting = false;
    }
  }

  /** Wait until no session runs: the window's own has exited and none is live. */
  private async ended(timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (!this.running) {
        // The window stopped polling with its session; ask once more.
        try {
          this.setStatus(statusFromResult(await api.sessionStatus()));
        } catch (e) {
          this.error = message(e);
          return false;
        }
        if (!isLive(this.status?.state)) return true;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return false;
  }

  async stop(attempt?: string): Promise<void> {
    try {
      const result = await api.stopSession(attempt);
      if (result.kind === "error") this.error = result.message;
    } catch (e) {
      this.error = message(e);
    }
  }

  /** A new session status; the map's markers go when the session leaves `ready`. */
  setStatus(next: Status | null): void {
    if (this.awaitingSession && next && next.id !== this.status?.id && isLive(next.state)) {
      this.packSession = next.id;
      this.awaitingSession = false;
    }
    this.attempt?.status(next);
    if (!feedSurvives(this.status, next)) this.mapFeed = null;
    this.status = next;
  }

  /** A `map-feed` event: the newest frame replaces the markers. */
  receiveMapFeed(event: unknown): void {
    this.mapFeed = takeFeed(this.mapFeed, event, this.status?.state);
  }

  /** Add one console line, dropping the oldest past the bound. */
  receive(line: OutputLine): void {
    this.received += 1;
    const next = [...this.console, line];
    this.console =
      next.length > MAX_CONSOLE_LINES ? next.slice(next.length - MAX_CONSOLE_LINES) : next;
  }
}

export const session = new Session();
