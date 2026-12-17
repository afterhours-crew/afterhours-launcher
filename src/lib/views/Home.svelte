<script lang="ts">
  import GameRail from "$lib/components/GameRail.svelte";
  import { navScope, toTop } from "$lib/console/focus";
  import { EMPTY_HOME, type RailEnd, type ShownGame } from "$lib/state/games";
  import { library } from "$lib/state/library.svelte";
  import { SETTINGS_LABELS, SETTINGS_PAGES } from "$lib/state/routes";

  // The console home: the row of game tiles, with Add and Settings at its
  // end, then the selected tile's name: for a game, a few of its numbers
  // (the game module's `stats`). Cross, or Down, on a game opens its hub
  // (the module's Hub): the row shrinks to the top, with Play and the
  // game's details below; on Add or Settings it opens that page. Options
  // (O, the Menu button) opens the game's page. In the hub, highlighting
  // another game in the small row shows that game's hub; highlighting Add
  // or Settings closes the hub. The row is one and the same
  // in both: it shrinks into the hub and grows back, never drawn anew. Its
  // buttons are the key
  // hints along the bottom (App.svelte). The game's art, or the launcher's
  // own animation, fills the window behind it.
  let {
    games,
    ends,
    onOpen,
    onOptions,
  }: {
    games: ShownGame[];
    /** The tiles after the games (games.ts: railEnds). */
    ends: RailEnd[];
    /** Cross on a tile (App.svelte: the hub, Add or Settings). */
    onOpen: (index: number) => void;
    /** Options on a game: its page. */
    onOptions: (game: ShownGame) => void;
  } = $props();

  let index = $derived(Math.min(library.picked, games.length + ends.length - 1));
  let rail: { step: (key: string) => boolean; current: () => HTMLElement | undefined } | undefined =
    $state();
  let game = $derived(games[index] ?? null);
  let end = $derived(game ? null : (ends[index - games.length] ?? null));
  // The hub is a game's: on Add or Settings the row stays large.
  let hub = $derived(library.hub && game !== null);
  const SETTINGS_LINE = `The launcher's own settings: ${SETTINGS_PAGES.map((page) =>
    SETTINGS_LABELS[page].toLowerCase(),
  ).join(", ")}.`;

  // While the hub is open the page is one highlight scope: the small row
  // and the hub's buttons. Circle closes it, and the highlight goes back to
  // the row's selected tile, which may be another game by then.
  function hubScope(node: HTMLElement, open: boolean) {
    let scope: ReturnType<typeof navScope> | null = null;
    const set = (on: boolean) => {
      if (on && !scope) {
        scope = navScope(node, {
          onBack: () => (library.hub = false),
          returnTo: () => rail?.current(),
        });
      } else if (!on && scope) {
        scope.destroy();
        scope = null;
        node.removeAttribute("data-nav-scope");
      }
    };
    set(open);
    return { update: set, destroy: () => set(false) };
  }

  // O opens the selected game's page (its options), as the key hint says.
  function keydown(event: KeyboardEvent) {
    const el = event.target as HTMLElement | null;
    if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)))
      return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key.toLowerCase() === "o" && game) {
      onOptions(game);
      return;
    }
    if (hub) return;
    // Nothing highlighted yet (the window just opened): Enter still acts on
    // the selected tile, as the hint says.
    const onItem = el instanceof Element ? el.closest("button, a, [data-nav]") : null;
    if (event.key === "Enter" && !onItem && !event.defaultPrevented) {
      event.preventDefault();
      onOpen(index);
    }
    // The arrows move along the row and Down opens the tile, from anywhere.
    if (!onItem && !event.defaultPrevented) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        onOpen(index);
      } else if (event.key === "ArrowUp") {
        // Above the row is the window's top row (Downloads).
        if (toTop(rail?.current())) event.preventDefault();
      } else if (rail?.step(event.key)) {
        event.preventDefault();
      }
    }
  }

  // Down from the top row comes back to the row's selected tile
  // (console/focus.ts sends this when no scope holds the highlight).
  $effect(() => {
    const fromTop = () => rail?.current()?.focus({ preventScroll: true });
    window.addEventListener("console-from-top", fromTop);
    return () => window.removeEventListener("console-from-top", fromTop);
  });
</script>

<svelte:window onkeydown={keydown} />

<main class:hub use:hubScope={hub}>
  <GameRail
    bind:this={rail}
    {games}
    {ends}
    selected={index}
    compact={hub}
    onSelect={(i) => {
      library.picked = i;
      // Add and Settings have no hub: highlighting one in the small row
      // closes the hub and the row grows back to its full size.
      if (i >= games.length) library.hub = false;
    }}
    {onOpen}
  />

  {#if hub && game}
    {@const Hub = game.Hub}
    {#key game.id}<Hub />{/key}
  {:else}
    <section
      class="info ah-on-art"
      aria-label={game?.name ?? (end === "settings" ? "Settings" : "Add a Game")}
    >
      {#if game}
        <h1>{game.name}</h1>
        <dl class="stats">
          {#each game.stats as stat (stat.label)}
            <div class="stat">
              <dt>{stat.label}</dt>
              <dd>{stat.value}</dd>
            </div>
          {/each}
        </dl>
      {:else if end === "settings"}
        <h1>Settings</h1>
        <p class="body">{SETTINGS_LINE}</p>
      {:else}
        <h1>{games.length === 0 ? EMPTY_HOME.title : "Add a Game"}</h1>
        <p class="body">{EMPTY_HOME.body}</p>
      {/if}
    </section>
  {/if}
</main>

<style>
  /* Under the top row: the tiles' row from y 140 at 1280 × 720. In a
     taller window the whole block moves down by --centre (App.svelte). The
     hub's small row sits right under the top row. */
  main {
    position: relative;
    isolation: isolate;
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    display: flex;
    flex-direction: column;
    padding-top: calc(72px + var(--centre, 0px));
    /* The row's own length and easing (GameRail.svelte). */
    transition: padding-top 360ms var(--ps-ease);
    animation: ps-fade 320ms var(--ps-ease) both;
  }
  main.hub {
    padding-top: 6px;
  }
  /* The hub's darkening is the window backdrop's (Backdrop.svelte,
     `hub`), so it reaches under the key hints to the bottom edge. */
  /* Measured from the concept at 1280 × 720: title caps from y 440, labels
     from 498, values 517 to 538; columns 68 px apart. */
  .info {
    padding: 26px 68px 0;
    animation: ps-fade 320ms var(--ps-ease) 80ms both;
  }
  @media (prefers-reduced-motion: reduce) {
    main,
    .info {
      transition: none;
      animation: none;
    }
  }
  h1 {
    margin: 0;
    font-size: 36px;
    line-height: 1.1;
    font-weight: 500;
    letter-spacing: -0.005em;
  }
  .stats {
    margin: 22px 0 0;
    display: flex;
    flex-wrap: wrap;
    gap: 14px 68px;
  }
  .stat {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  dt {
    font-size: 11px;
    line-height: 16px;
    color: var(--ink);
  }
  dd {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 29px;
    line-height: 1.1;
    font-weight: 400;
  }
  .body {
    margin: 22px 0 0;
    max-width: 560px;
    font-size: 17px;
    line-height: 1.5;
  }
</style>
