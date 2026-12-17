import { describe, expect, it } from "vitest";
import { parseRoute } from "$lib/state/routes";
import { ID } from "./nav";
import { SECTIONS } from "./sections";

describe("this game's page", () => {
  it("lists its sections in the designed order", () => {
    expect(SECTIONS.map((section) => section.label)).toEqual([
      "Overview",
      "Driver",
      "World",
      "Mods",
      "Server",
      "Logs",
      "Game files",
    ]);
  });

  it("keeps Settings out of its sections: it belongs to the launcher", () => {
    expect(SECTIONS.map((section) => section.id)).not.toContain("settings");
  });

  it("marks no section as coming: none waits on a server feature", () => {
    expect(SECTIONS.filter((section) => section.upcoming?.())).toEqual([]);
  });

  it("gives Driver and Logs their pages, each opening on its first", () => {
    const pages = (id: string) => SECTIONS.find((s) => s.id === id)?.subs?.map((p) => p.id);
    expect(pages("profile")).toEqual(["overview", "cars", "story", "save-data"]);
    expect(pages("logs")).toEqual(["sessions", "viewer", "connections"]);
    expect(pages("world")).toBeUndefined();
  });

  it("has an address for every section and page, and the old ones still open", () => {
    const games = [{ id: ID, sections: SECTIONS }];
    expect(parseRoute("#/games/nfs16/profile/edit-driver", games)).toEqual({
      view: "game",
      game: "nfs16",
      section: "profile",
      sub: "overview",
    });
    expect(parseRoute("#/logs/connections", games)).toMatchObject({
      game: "nfs16",
      section: "logs",
      sub: "connections",
    });
    expect(parseRoute("#/mods", games)).toMatchObject({ game: "nfs16", section: "mods" });
    expect(parseRoute("#/host", games)).toMatchObject({ game: "nfs16", section: "server" });
  });
});
