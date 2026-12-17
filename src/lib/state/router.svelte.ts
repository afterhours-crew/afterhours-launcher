// The current screen, kept in the address hash so links and the browser
// preview open any screen directly (`#/games/<game>/profile/cars`).

import {
  HOME,
  formatRoute,
  gameRoute,
  parseRoute,
  settingsPage,
  type GameRoutes,
  type LauncherView,
  type Route,
} from "./routes";

export class Router {
  route = $state<Route>(HOME);
  private fromPlayerGames = false;
  /** Where the player's profile was opened from; Back returns there. */
  private beforePlayer: Route = HOME;
  private games: readonly GameRoutes[] = [];

  /**
   * The games whose pages have addresses (main.ts, from the registry), and
   * the address the window opened at.
   */
  use(games: readonly GameRoutes[]): void {
    this.games = games;
    if (typeof window === "undefined") return;
    this.route = parseRoute(window.location.hash, games);
    window.addEventListener("hashchange", () => {
      this.select(parseRoute(window.location.hash, this.games));
    });
  }

  private select(next: Route): void {
    // A game opened from the profile goes back to it: that return keeps the
    // place the profile itself was opened from.
    const returning = this.route.view === "game" && this.fromPlayerGames;
    if (next.view === "player" && this.route.view !== "player" && !returning) {
      this.beforePlayer = this.route.view === "setup" ? HOME : this.route;
    }
    if (next.view !== "game" || this.route.view !== "game" || next.game !== this.route.game) {
      this.fromPlayerGames =
        next.view === "game" && this.route.view === "player" && this.route.section === "games";
    }
    this.route = next;
  }

  leaveGame(): void {
    if (this.fromPlayerGames) this.go("player", "games");
    else this.go("home");
  }

  /** Back from the player's profile: the screen it was opened from. */
  leavePlayer(): void {
    this.show(this.beforePlayer);
  }

  private show(next: Route): void {
    this.select(next);
    if (typeof window !== "undefined") window.location.hash = formatRoute(next);
  }

  /** One of the launcher's own screens; `page` is the Settings page. */
  go(view: Exclude<LauncherView, "setup">, page: string | null = null): void {
    this.show({
      view,
      game: null,
      section:
        view === "settings"
          ? settingsPage(page)
          : view === "player" && page === "games"
            ? "games"
            : null,
      sub: null,
    });
  }

  /** A game's setup. */
  setup(game: string): void {
    this.show({ view: "setup", game, section: null, sub: null });
  }

  /** A game's page: a section of it, and a sub-page of that; else its first. */
  game(id: string, section: string | null = null, sub: string | null = null): void {
    const game = this.games.find((g) => g.id === id);
    if (game) this.show(gameRoute(game, section, sub));
  }
}

export const router = new Router();
