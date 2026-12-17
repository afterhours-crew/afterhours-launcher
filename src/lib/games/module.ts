// What a game gives the launcher (docs/GAME-MODULES.md). The shell (the home
// row, the hub and game page frames, the router, the updater) works only
// with this: it knows no game by name. A game's module, games/<id>/window,
// exports one of these as `game`.

import type { Component } from "svelte";
import type { BackupReport } from "$lib/api/types";

/** A section of a game's page: an entry of its side menu and its screen. */
export interface GameSection {
  id: string;
  label: string;
  /** The section's screen. It reads its open sub-page from the router. */
  screen: Component;
  /**
   * The section's own sub-pages (tabs across its top); the first is where
   * the section opens.
   */
  subs?: readonly { id: string; label: string }[];
  /** The section is coming in a future update: its menu entry carries the clock. */
  upcoming?: () => boolean;
}

/** The game's one button: Play, or what a press does right now. */
export interface PlayModel {
  label: string;
  /** Nothing to run now; `reason` says why. */
  disabled: boolean;
  busy: boolean;
  reason: string | null;
  /** A press stops what is running. */
  live: boolean;
  run: () => void;
}

/** Whether a launcher update may install now, as one game sees it. */
export type Gate = { allowed: true } | { allowed: false; reason: string; message: string };

/**
 * Where a part of a game with releases of its own (its server) comes from,
 * as games/games.json says and the registry carries it.
 */
export interface ComponentSource {
  id: string;
  name: string;
  /**
   * The address that describes its latest release, as GitHub's
   * `releases/latest` does; its files and page are found from there.
   */
  releases: string;
  /**
   * The minisign public key its own updates must be signed with; `null`
   * while it only ever arrives with the launcher.
   */
  publicKey: string | null;
}

/** A published release of a component. */
export interface ComponentRelease {
  tag: string;
  title: string;
  /** The release's own notes, as its publisher wrote them (Markdown). */
  notes: string;
  /** Its page, for the details, when the release names one. */
  url: string | null;
  published_utc: string | null;
}

/** What a look for a component's updates found. */
export interface ComponentCheck {
  /** The version in use; `null` while it is not installed. */
  in_use: string | null;
  /** It has a key in games/games.json, so it can update on its own. */
  updatable: boolean;
  /** The latest release, when it is newer than the one in use. */
  latest: ComponentRelease | null;
}

/** What the launcher's updater has to know about a game's bundled server. */
export interface GameUpdates {
  /** The server version this build bundles for the game, such as `v0.5.0`. */
  serverTag: () => string | null;
  /** Whether replacing the game's server now is safe (no session runs). */
  gate: () => Promise<Gate>;
  /** Copy the game's saves aside before its server changes. */
  backup: (from: string, to: string) => Promise<BackupReport>;
  /**
   * Before one of the game's components is replaced by its own update: stop
   * what uses it when nothing is being played, and say whether it may be
   * replaced now. Without this, `gate` decides.
   */
  prepare?: (component: string) => Promise<Gate>;
  /**
   * After a component was replaced, or put back: take it into use again.
   * A problem with it, in words, or `null` when it works.
   */
  settle?: (component: string) => Promise<string | null>;
}

/** Operations on one game's currently selected local save. Its backend owns all file access. */
export interface GameSaveData {
  id: string;
  name: string;
  readOnly: string | null;
  openFolder(): Promise<void>;
  saveCopy(): Promise<string | null>;
  /** Returns the recovery copy, or null if the player cancelled. */
  chooseCopy(): Promise<string | null>;
  restoreCopy(source: string): Promise<string | null>;
  resetProgress(): Promise<string | null>;
}

export interface GameModule {
  /** Its folder under `games/`, its backend plugin's name and its key in settings. */
  id: string;
  name: string;
  /** Letters on the tile until the game's own icon is read; never a logo. */
  short: string;
  /** The game's world, under its name. */
  place: string;
  /** One line for the supported-games list. */
  blurb: string;
  /** The game's maker, year and kind, under its name; or none. */
  facts: string | null;
  /** The game's colour as "r,g,b": tile and backdrop glow. */
  tint: string;
  /** Backdrop art behind the home and the game's page; or none (a tinted floor). */
  art: string | null;
  /** Portrait key art for Add a game and behind the setup; or none (the letters). */
  cover: string | null;

  /** The game page's side menu, in order; the first is where the page opens. */
  sections: readonly GameSection[];

  /** Its setup has finished on this PC. Reactive. */
  readonly added: boolean;
  /** Its game folder is still known. Reactive. */
  readonly installed: boolean;
  /** The game's own icon as a `data:` address, once read. Reactive. */
  readonly icon: string | null;
  /** Reactive. */
  readonly play: PlayModel;
  /** A few numbers under the game's name on the home, most telling first. Reactive. */
  readonly stats: readonly { label: string; value: string }[];

  /** The hub under the home's row: Play and what is worth knowing before playing. */
  Hub: Component;
  /** The setup that adds the game. */
  Setup: Component<{ onDone: () => void; onCancel: () => void }>;
  /** What the game has to say, in the window's notifications column. */
  Notices?: Component;
  /** Questions the game asks over the whole window. */
  Prompts?: Component;
  /** The game's rows on the launcher's Settings → General. */
  Settings?: Component;
  /** The game's rows on the launcher's Settings → About. */
  About?: Component;

  /**
   * The game's components on this PC, for the launcher's Downloads: the
   * ones games/games.json lists for it.
   */
  /**
   * The game's own rows about each of its components on Settings →
   * Components, by component id. Everything else about a component (what
   * it is, installing, updating, going back) is the launcher's, for every
   * component games/games.json names for the game (docs/GAME-MODULES.md,
   * "The component API").
   */
  componentDetails?: Readonly<Record<string, Component>>;

  /** Read-only save locations and activity shown on the active player's Games tab. */
  readonly profileDetails?: readonly { label: string; value: string; path?: boolean }[];

  /** The selected local save. Omit when the game or its remote host owns the files elsewhere. */
  readonly savedData?: GameSaveData | null;

  /** Game-owned destinations on the active player's Games tab. */
  readonly profileLinks?: readonly { label: string; section: string; sub?: string }[];

  /** Release resources owned by the active player before switching profiles. */
  beforeProfileSwitch?: () => Promise<void>;

  /** The switch did not happen: take back into use what it released. */
  resumeProfile?: () => Promise<void>;

  /** Called once when the window opens: load what the game needs. */
  start: () => void | Promise<void>;
  /** The game bundles a server the launcher's updater has to respect. */
  updates?: GameUpdates;
}
