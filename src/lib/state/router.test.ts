import { beforeEach, describe, expect, it } from "vitest";
import { Router } from "./router.svelte";

const game = (id: string) => ({
  id,
  sections: [{ id: "profile", subs: [{ id: "overview" }] }, { id: "server" }],
});

describe("back from the player's profile", () => {
  let router: Router;
  beforeEach(() => {
    router = new Router();
    router.use([game("racing")]);
  });

  // Spec: GUI-PRO-005 (partly: Back returns to Home)
  it("returns home when it was opened from home", () => {
    router.go("player");
    router.go("player", "games");
    router.leavePlayer();
    expect(router.route.view).toBe("home");
  });

  it("returns to the game page it was opened from", () => {
    router.game("racing", "server");
    router.go("player");
    router.leavePlayer();
    expect(router.route).toMatchObject({ view: "game", game: "racing", section: "server" });
  });

  // Spec: GUI-PRO-016 (partly: Back returns to the Games tab)
  it("keeps its own way back across a game opened from its Games tab", () => {
    router.go("player", "games");
    router.game("racing", "profile", "overview");
    router.leaveGame();
    expect(router.route).toMatchObject({ view: "player", section: "games" });
    router.leavePlayer();
    expect(router.route.view).toBe("home");
  });
});
