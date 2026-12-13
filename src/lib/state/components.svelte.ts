// Every game's components (its server), as the launcher keeps them: what is
// installed (components_installed), updates looked for in the background as
// the launcher's own are, and downloads carried out when the player starts
// one from Downloads, a game's hub, Settings → Components or a game's setup
// (or by themselves, with updates on Automatic). One download per component,
// whichever place started it; every place shows the same state.
//
// The components are the ones games/games.json names (SOURCES); the
// commands are the launcher's own (src/lib/api/components.ts). A game adds
// only its hooks (GameModule.updates: when its component may be replaced,
// copying its saves, taking the new one into use); the steps are in
// componentflow.ts. specs/components/game-components.feature says what must
// hold.

import { componentApi, type ComponentInfo } from "$lib/api/components";
import { inTauri } from "$lib/api/tauri";
import type { ComponentCheck, ComponentSource, GameModule } from "$lib/games/module";
import { SOURCES } from "$lib/games/registry";
import { IDLE, runUpdate, type ComponentState } from "./componentflow";
import { launcher } from "./launcher.svelte";
import { previewFlag, sampleMode } from "./preview";
import { CHECK_INTERVAL_MS, FIRST_CHECK_DELAY_MS, backgroundChecks } from "./updates";

/** A component's key in the store: its game and its id. */
export function componentKey(game: string, component: string): string {
  return `${game}:${component}`;
}

function text(e: unknown): string {
  return String(e instanceof Error ? e.message : e);
}

/** What the store needs from the launcher's component commands. */
type Backend = typeof componentApi;

/**
 * The browser preview's backend: each listed component at v0.5.0 (none with
 * `&missing`), and with `&update` a made-up v0.5.1 that "downloads" over a
 * few seconds, so every place can be looked at with an update on offer,
 * under way and done.
 */
function simulated(): Backend {
  const next = "v0.5.1";
  const versions = new Map<string, string | null>();
  const version = (game: string, id: string) => {
    const key = componentKey(game, id);
    if (!versions.has(key)) versions.set(key, previewFlag("missing") ? null : "v0.5.0");
    return versions.get(key) ?? null;
  };
  const info = (game: string, source: ComponentSource): ComponentInfo => {
    const in_use = version(game, source.id);
    return {
      game,
      id: source.id,
      name: source.name,
      details: {
        in_use,
        origin: in_use ? "downloaded" : null,
        installed_utc: in_use ? "2026-12-11T09:30:00Z" : null,
        previous: in_use === next ? "v0.5.0" : null,
        program: in_use
          ? `C:\\Afterhours\\AfterhoursData\\games\\${game}\\${source.id}\\${in_use}\\Afterhours2015Server.exe`
          : null,
        folder: `C:\\Afterhours\\AfterhoursData\\games\\${game}\\${source.id}`,
        updatable: source.publicKey !== null,
        key_id: source.publicKey ? "7B0BCAB0C98BA6E3" : null,
        releases: source.releases,
      },
      running: in_use ? { source: "downloaded", path: "" } : null,
      error: in_use ? null : "The server is not installed yet.",
    };
  };
  const offering = previewFlag("update") || previewFlag("missing");
  return {
    installed: async () =>
      Object.entries(SOURCES).flatMap(([game, sources]) =>
        sources.map((source) => info(game, source)),
      ),
    check: async (game, id): Promise<ComponentCheck> => {
      const in_use = version(game, id);
      return {
        in_use,
        updatable: true,
        latest:
          offering && in_use !== next
            ? {
                tag: next,
                title: `Sample release ${next}`,
                notes: "## Fixed\n\n- **Rivals stay on the road.** A made-up note for the preview.",
                url: "https://github.com/afterhours-crew/afterhours-launcher/releases",
                published_utc: "2026-12-10T12:00:00Z",
              }
            : null,
      };
    },
    download: (_game, _id, _tag, onProgress) =>
      new Promise((resolve) => {
        const total = 11.3 * 1_048_576;
        let done = 0;
        const timer = setInterval(() => {
          done = Math.min(total, done + total / 30);
          onProgress(done, total);
          if (done >= total) {
            clearInterval(timer);
            resolve();
          }
        }, 150);
      }),
    activate: async (game, id, tag) => {
      await new Promise((resolve) => setTimeout(resolve, 900));
      versions.set(componentKey(game, id), tag);
    },
    revert: async (game, id) => {
      versions.set(componentKey(game, id), "v0.5.0");
    },
    openFolder: async () => {},
  };
}

export class Components {
  /** Each component's update, by key. */
  states = $state<Record<string, ComponentState>>({});
  /** What is on this PC, by key; filled once the window has loaded. */
  installed = $state<Record<string, ComponentInfo>>({});
  private games: readonly GameModule[] = [];
  private backend: Backend = componentApi;
  private busy = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private started = false;

  get working(): boolean {
    return this.busy.size > 0;
  }

  /** The games whose hooks the updates use (main.ts, from the registry). */
  use(games: readonly GameModule[]): void {
    this.games = games;
    if (!inTauri && sampleMode) this.backend = simulated();
  }

  /** Where the update of `component` of `game` is. */
  state(game: string, component: string): ComponentState {
    return this.states[componentKey(game, component)] ?? IDLE;
  }

  /** What is on this PC of `component` of `game`, once known. */
  info(game: string, component: string): ComponentInfo | null {
    return this.installed[componentKey(game, component)] ?? null;
  }

  /** The version in use; `null` while not installed or not known yet. Reactive. */
  version(game: string, component: string): string | null {
    return this.info(game, component)?.details.in_use ?? null;
  }

  /** Known not to be installed. Reactive. */
  missing(game: string, component: string): boolean {
    const info = this.info(game, component);
    return info !== null && info.details.in_use === null;
  }

  /** Every component the list names for `game` is installed. Reactive. */
  allInstalled(game: string): boolean {
    return (SOURCES[game] ?? []).every((source) => this.version(game, source.id) !== null);
  }

  /** Read again what is on this PC. */
  async refresh(): Promise<void> {
    if (!inTauri && !sampleMode) return;
    try {
      const all = await this.backend.installed();
      this.installed = Object.fromEntries(
        all.map((info) => [componentKey(info.game, info.id), info]),
      );
    } catch {
      // Before a game's backend has registered: read again later.
    }
  }

  /** Begin background checks; called once the window has loaded. */
  start(): void {
    if (this.started) return;
    this.started = true;
    void this.refresh();
    if (!inTauri && !sampleMode) return;
    // After the launcher's own first check, so the two do not start together.
    this.schedule(!inTauri ? 600 : FIRST_CHECK_DELAY_MS + 4_000);
  }

  private schedule(ms: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.background(), ms);
  }

  private async background(): Promise<void> {
    await this.refresh();
    if (backgroundChecks(launcher.settings.updates.mode)) await this.checkAll(false);
    else await this.checkMissing();
    this.schedule(CHECK_INTERVAL_MS);
  }

  private *listed(): Generator<[GameModule, ComponentSource]> {
    for (const game of this.games) {
      for (const source of SOURCES[game.id] ?? []) yield [game, source];
    }
  }

  /** Look for updates of every component. */
  async checkAll(manual: boolean): Promise<void> {
    for (const [game, source] of this.listed()) await this.check(game.id, source.id, manual);
  }

  /** A component a game in the library is missing is looked for even with
   *  updates Off: the game cannot be played without it (GUI-CMP-002). */
  private async checkMissing(): Promise<void> {
    for (const [game, source] of this.listed()) {
      if (game.added && !this.version(game.id, source.id)) {
        await this.check(game.id, source.id, false);
      }
    }
  }

  /** Look for an update of one component. Errors are shown only when
   *  `manual`, or when it is missing. */
  async check(game: string, component: string, manual: boolean): Promise<void> {
    const key = componentKey(game, component);
    if (this.busy.has(key)) return;
    // An update that waits with its download keeps waiting.
    if (this.state(game, component).phase === "waiting") return;
    this.busy.add(key);
    if (manual) this.states[key] = { ...IDLE, phase: "checking" };
    try {
      const result = await this.backend.check(game, component);
      const missing = result.in_use === null;
      this.states[key] = result.latest
        ? { ...IDLE, phase: "available", latest: result.latest, missing }
        : missing
          ? {
              ...IDLE,
              phase: "error",
              missing,
              message: "No release of it can be downloaded yet. Try again later.",
            }
          : IDLE;
    } catch (e) {
      const missing = this.version(game, component) === null;
      this.states[key] =
        manual || missing
          ? { ...IDLE, phase: "error", missing, message: `Could not look for it: ${text(e)}` }
          : IDLE;
    } finally {
      this.busy.delete(key);
    }
    if (
      this.states[key]?.phase === "available" &&
      launcher.settings.updates.mode === "auto" &&
      !manual &&
      !this.states[key]?.missing
    ) {
      await this.update(game, component);
    }
  }

  /**
   * Download and install: the release on offer, or else the latest, looked
   * for first. The one action behind Download and Update everywhere; a
   * second press while it runs starts nothing (GUI-CMP-003).
   */
  async download(game: string, component: string): Promise<void> {
    const key = componentKey(game, component);
    if (this.busy.has(key)) return;
    if (!this.state(game, component).latest) await this.check(game, component, true);
    await this.update(game, component);
  }

  /**
   * Install the release on offer: the steps of componentflow.ts, with the
   * game's hooks. An update that had to wait is tried again with its
   * download kept.
   */
  async update(game: string, component: string): Promise<void> {
    const key = componentKey(game, component);
    const state = this.state(game, component);
    const release = state.latest;
    const owner = this.games.find((g) => g.id === game);
    if (!owner || !release || this.busy.has(key)) return;
    this.busy.add(key);
    const hooks = owner.updates;
    const backend = this.backend;
    try {
      await runUpdate({
        release,
        from: this.version(game, component),
        downloaded: state.downloaded,
        download: (onProgress) => backend.download(game, component, release.tag, onProgress),
        prepare: () =>
          hooks?.prepare?.(component) ?? hooks?.gate() ?? Promise.resolve({ allowed: true }),
        // Saves there are to copy only once the game has been set up.
        backup: (from, to) =>
          hooks && owner.added ? hooks.backup(from, to) : Promise.resolve(null),
        activate: () => backend.activate(game, component, release.tag),
        settle: () => hooks?.settle?.(component) ?? Promise.resolve(null),
        revert: () => backend.revert(game, component),
        report: (next) => (this.states[key] = next),
      });
    } finally {
      this.busy.delete(key);
      await this.refresh();
    }
  }

  /** Back to the release in use before the last switch; the game takes it
   *  into use (GUI-CMP-009). */
  async goBack(game: string, component: string): Promise<void> {
    const key = componentKey(game, component);
    if (this.busy.has(key)) return;
    this.busy.add(key);
    try {
      await this.backend.revert(game, component);
      await this.games.find((g) => g.id === game)?.updates?.settle?.(component);
    } finally {
      this.busy.delete(key);
      await this.refresh();
    }
  }

  openFolder(game: string, component: string): Promise<void> {
    return this.backend.openFolder(game, component);
  }
}

export const components = new Components();
