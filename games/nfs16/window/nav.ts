// This game's sections and how its screens move between them. Addresses are
// the launcher's (`#/games/nfs16/<section>/<page>`, $lib/state/routes); the
// sections' screens are listed in ./sections.ts.

import { router } from "$lib/state/router.svelte";

/** The game's id: its folder under `games/`, its backend plugin and its settings key. */
export const ID = "nfs16";

/** The sections of the game's page, in its side menu. */
export type Section = "garage" | "profile" | "world" | "mods" | "server" | "logs" | "files";

/** Driver's pages; the first is where Driver opens. */
export const PROFILE_PAGES = ["overview", "cars", "story", "save-data", "edit-driver"] as const;
export type ProfileSection = (typeof PROFILE_PAGES)[number];

/** Logs' pages; the first is where Logs opens. */
export const LOGS_PAGES = ["sessions", "viewer", "connections"] as const;
export type LogsSection = (typeof LOGS_PAGES)[number];

export const PAGE_LABELS: Record<ProfileSection | LogsSection, string> = {
  overview: "Overview",
  cars: "Cars",
  story: "Story",
  "save-data": "Save data",
  "edit-driver": "Launcher profile",
  sessions: "Sessions",
  viewer: "Log viewer",
  connections: "Connections",
};

/** Open a section of this game's page, and one of its pages. */
export function go(section: Section, page: ProfileSection | LogsSection | null = null): void {
  router.game(ID, section, page);
}

/** The open page of the open section, when the section has pages. */
export function openPage(): string | null {
  const route = router.route;
  return route.view === "game" && route.game === ID ? route.sub : null;
}
