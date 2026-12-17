// Need for Speed (2015): everything the launcher shows and does for this
// game. `game` is the module the launcher's registry imports
// (src/lib/games/registry.ts, docs/GAME-MODULES.md); nothing outside this
// folder is needed to add or remove the game.

import type { GameModule, Gate } from "$lib/games/module";
import AboutRows from "./AboutRows.svelte";
import Hub from "./Hub.svelte";
import Notices from "./Notices.svelte";
import Prompts from "./Prompts.svelte";
import ServerDetails from "./ServerDetails.svelte";
import Setup from "./Setup.svelte";
import { ART, BLURB, COVER, FACTS, NAME, PLACE, SHORT, TINT } from "./about";
import { api } from "./api/tauri";
import { ID } from "./nav";
import { SECTIONS } from "./sections";
import { lastSession } from "./state/garage";
import { gameIcon } from "./state/gameicon.svelte";
import { launch } from "./state/launch.svelte";
import { driverSave } from "./state/saved-data";
import { saveFacts } from "./state/profile";
import { current, records } from "./state/records.svelte";
import { session } from "./state/session.svelte";
import { start } from "./state/start.svelte";
import { isLive } from "./state/launchbar";
import { installGate } from "./state/updategate";

async function gate(): Promise<Gate> {
  try {
    return installGate(await api.sessionActivity());
  } catch (e) {
    const why = String(e instanceof Error ? e.message : e);
    return {
      allowed: false,
      reason: "unverified-session",
      message: `The update waits: could not check for a running session (${why}).`,
    };
  }
}

/**
 * Before the server is replaced by an update of its own: never under a game;
 * a server that only hosts (the launcher starts it when it opens) is stopped
 * first, and `settle` starts it again.
 */
async function prepare(): Promise<Gate> {
  const status = session.status;
  if (isLive(status?.state) && status?.game_running) {
    return {
      allowed: false,
      reason: "in-game",
      message: "The update waits: a game is running. It installs once you stop playing.",
    };
  }
  if (!(await session.stopForUpdate())) {
    return {
      allowed: false,
      reason: "unverified-session",
      message: `The update waits: the server did not stop${session.error ? ` (${session.error})` : " in time"}.`,
    };
  }
  return gate();
}

/** After the server was replaced or put back: read it again and host again. */
async function settle(): Promise<string | null> {
  await session.refreshInfo();
  const problem = session.info?.server.error ?? null;
  await session.refreshServer();
  return problem;
}

export const game: GameModule = {
  id: ID,
  name: NAME,
  short: SHORT,
  place: PLACE,
  blurb: BLURB,
  facts: FACTS,
  tint: TINT,
  art: ART,
  cover: COVER,
  sections: SECTIONS,

  get added() {
    return session.settings.first_run_done;
  },
  get installed() {
    return session.settings.game_dir !== null;
  },
  get icon() {
    return gameIcon.url;
  },
  get play() {
    return launch.button;
  },
  // Under the game's name on the home: the server, the driver's REP level
  // and how the last session went.
  get stats() {
    const profile = current(records.profile);
    const sessions = current(records.sessions)?.sessions ?? null;
    const last = lastSession(session.status, sessions, new Date());
    const line = launch.model.stateLine;
    return [
      { label: "Server", value: line.split(" · ")[0] ?? line },
      { label: "REP level", value: String(profile?.reputation?.level ?? "–") },
      { label: last?.title ?? "Last session", value: last?.state ?? "None yet" },
    ];
  },

  get profileDetails() {
    const remote = session.settings.server;
    const save = current(records.profile)?.save;
    const data = session.settings.data_dir ?? session.info?.data_dir;
    const rows = [];
    if (remote) rows.push({ label: "Save Host", value: remote.url });
    if (save?.path)
      rows.push({
        label: remote ? "Save File on Server" : "Save File",
        value: save.path,
        path: true,
      });
    else if (!remote && data) rows.push({ label: "Save Data Folder", value: data, path: true });
    else
      rows.push({
        label: "Save Location",
        value: remote ? "Managed by the server" : "Unavailable",
      });
    if (save) rows.push({ label: "Last Saved", value: saveFacts(save, new Date()).saved });
    return rows;
  },

  get savedData() {
    return driverSave();
  },
  get profileLinks() {
    const links: { label: string; section: string; sub?: string }[] = [
      { label: "Driver Profile", section: "profile", sub: "overview" },
    ];
    if (!session.settings.server && (session.running || isLive(session.status?.state)))
      links.push({ label: "Server Controls", section: "server" });
    return links;
  },

  Hub,
  Setup,
  Notices,
  Prompts,
  About: AboutRows,

  // Its server is the launcher's to install and keep (games/games.json
  // names it; the backend registers it); these are its own rows about it.
  componentDetails: { server: ServerDetails },

  async beforeProfileSwitch() {
    if (!session.loaded || launch.button.busy || session.status?.game_running) {
      throw new Error("Finish the current game session before switching profiles.");
    }
    if (!session.settings.server && !(await session.stopForUpdate())) {
      throw new Error(session.error ?? "Could not stop the local server.");
    }
    const result = await gate();
    if (!result.allowed)
      throw new Error("Close the running game session before switching profiles.");
  },
  resumeProfile: () => session.resumeHost(),
  start,
  updates: {
    serverTag: () => session.serverTag,
    gate,
    backup: (from, to) => api.backupSaves(from, to),
    prepare,
    settle,
  },
};
