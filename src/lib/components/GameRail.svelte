<script lang="ts">
  import "$lib/console/console.css";
  import { toTop } from "$lib/console/focus";
  import IconPlus from "@tabler/icons-svelte/icons/plus";
  import IconSettings from "@tabler/icons-svelte/icons/settings";
  import { STATE_WORDS, railStep, type RailEnd, type ShownGame } from "$lib/state/games";

  // The row of tiles on the console home: one per added game, then Add
  // (while a supported game is still to be added) and Settings.
  //
  // Large, the row slides so the selected tile always stands first, at the
  // page margin, with the one before it peeking in from the left. The
  // selected tile is larger and ringed. Arrow keys, Home and End move along
  // the row (one tab stop, roving focus); Enter, Down, or a click on the
  // selected tile opens it: the game's hub, the supported list, or Settings.
  //
  // Compact (a game's hub is open), the same tiles shrink to small icons
  // along the top and the whole row shows, as the console's: the sizes and
  // the slide animate from one to the other, nothing is drawn anew. The hub's
  // highlight (focus.ts) moves along it; a game's tile selects that game,
  // Add and Settings open their pages.
  let {
    games,
    ends,
    selected,
    compact = false,
    onSelect,
    onOpen,
  }: {
    games: ShownGame[];
    /** The tiles after the games (games.ts: railEnds). */
    ends: RailEnd[];
    /** The selected tile: a game's index, or `games.length +` an end's. */
    selected: number;
    /** Small, along the top of a game's hub. */
    compact?: boolean;
    onSelect: (index: number) => void;
    /** Enter, Down or a click on the selected tile. */
    onOpen: (index: number) => void;
  } = $props();

  /** An unselected tile's side and the gap between tiles. */
  const SIDE = 167;
  const GAP = 11;
  const END_LABELS: Record<RailEnd, string> = { add: "Add a Game", settings: "Settings" };

  let tiles: HTMLButtonElement[] = $state([]);
  let count = $derived(games.length + ends.length);
  let shift = $derived(compact ? 0 : selected * (SIDE + GAP));

  // The selected tile holds the highlight from the start, so the arrows,
  // Enter and a controller act on the row at once.
  // Coming back from a page, the page's own highlight goes only after the
  // row is drawn, so the row looks again a moment later.
  $effect(() => {
    const tile = tiles[selected];
    if (!tile || compact) return;
    const grab = () => {
      if (document.activeElement === document.body || !document.activeElement) {
        tile.focus({ preventScroll: true });
      }
    };
    grab();
    const later = setTimeout(grab, 60);
    return () => clearTimeout(later);
  });

  /** The selected tile, for the highlight to return to (Home.svelte). */
  export function current(): HTMLButtonElement | undefined {
    return tiles[selected];
  }

  /** Moves along the row from outside it (Home.svelte: nothing highlighted). */
  export function step(key: string): boolean {
    if (compact) return false;
    const next = railStep(selected, key, count);
    if (next === null) return false;
    onSelect(next);
    tiles[next]?.focus({ preventScroll: true });
    return true;
  }

  function keydown(event: KeyboardEvent, index: number) {
    // Compact, the hub's highlight moves along the row.
    if (compact) return;
    if (event.key === "Enter" || event.key === "ArrowDown") {
      event.preventDefault();
      onOpen(index);
      return;
    }
    // Above the row is the window's top row (Downloads).
    if (event.key === "ArrowUp") {
      if (toTop(tiles[index])) event.preventDefault();
      return;
    }
    const next = railStep(index, event.key, count);
    if (next === null) return;
    event.preventDefault();
    onSelect(next);
    tiles[next]?.focus();
  }

  function press(index: number) {
    if (compact) {
      if (index < games.length) onSelect(index);
      else onOpen(index);
    } else if (index === selected) onOpen(index);
    else onSelect(index);
  }
</script>

<div
  class="rail"
  class:compact
  role="group"
  aria-label="Your games"
  data-nav-group={compact ? "" : undefined}
  data-nav-current={compact ? "" : undefined}
>
  <div class="track" style="transform: translateX(-{shift}px)">
    {#each games as game, index (game.id)}
      {@const on = index === selected}
      <button
        type="button"
        class="tile"
        class:on
        class:has-icon={!!game.icon}
        bind:this={tiles[index]}
        tabindex={on ? 0 : -1}
        data-nav={compact ? "" : undefined}
        data-nav-quiet={compact ? "" : undefined}
        aria-pressed={compact ? undefined : on}
        aria-current={compact && on ? "true" : undefined}
        aria-label="{game.name}, {STATE_WORDS[game.state]}"
        style="--tint: {game.tint}"
        onclick={() => press(index)}
        onfocus={() => compact && onSelect(index)}
        onkeydown={(e) => keydown(e, index)}
      >
        {#if game.icon}
          <img src={game.icon} alt="" />
        {:else}
          <span class="short" aria-hidden="true">{game.short}</span>
        {/if}
        {#if game.state !== "ready"}<span
            class="badge"
            class:warn={game.state === "update"}
            aria-hidden="true"
          ></span>{/if}
      </button>
    {/each}
    {#each ends as end, i (end)}
      {@const index = games.length + i}
      {@const on = index === selected}
      <button
        type="button"
        class="tile end"
        class:on
        bind:this={tiles[index]}
        tabindex={on ? 0 : -1}
        data-nav={compact ? "" : undefined}
        aria-pressed={compact ? undefined : on}
        aria-label={END_LABELS[end]}
        onclick={() => press(index)}
        onfocus={() => compact && onSelect(index)}
        onkeydown={(e) => keydown(e, index)}
      >
        {#if end === "add"}
          <IconPlus stroke={1.4} aria-hidden="true" />
        {:else}
          <IconSettings stroke={1.4} aria-hidden="true" />
        {/if}
      </button>
    {/each}
  </div>
</div>

<style>
  /* One easing and length for every size change, so the row moves as one. */
  .rail {
    --morph: 360ms var(--ps-ease);
    /* Room for the selected tile's ring; the large row runs off both edges. */
    overflow: hidden;
    /* Above the hub under it, which fades in (an animated layer of its
       own) and scrolls: the row and its rings are never drawn under it. */
    position: relative;
    z-index: 1;
    /* Its own height always: the hub under it takes what is left and
       scrolls, never squeezing the row. */
    flex-shrink: 0;
  }
  .track {
    display: flex;
    align-items: center;
    gap: 11px;
    padding-left: 69px;
    height: 214px;
    transition:
      transform var(--morph),
      height var(--morph);
  }
  .compact .track {
    height: 112px;
    gap: 12px;
  }
  .tile {
    position: relative;
    flex: 0 0 auto;
    width: 167px;
    height: 167px;
    margin: 0;
    border-radius: 10px;
    display: grid;
    place-items: center;
    color: var(--ink);
    background: linear-gradient(150deg, rgba(var(--tint), 0.55), rgba(16, 16, 22, 0.95));
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
    outline: 3px solid transparent;
    outline-offset: 4px;
    transition:
      width var(--morph),
      height var(--morph),
      margin var(--morph),
      border-radius var(--morph),
      opacity 200ms ease,
      outline-color 160ms ease-out;
  }
  .tile.on {
    width: 196px;
    height: 196px;
    /* 16 px to the tile before, 19 px to the one after, as measured. */
    margin: 0 8px 0 5px;
  }
  /* Compact: small icons, the selected one a little larger; the others
     dimmed until highlighted. */
  .compact .tile {
    width: 78px;
    height: 78px;
    border-radius: 9px;
    opacity: 0.7;
  }
  .compact .tile.on {
    width: 92px;
    height: 92px;
    margin: 0;
    opacity: 1;
  }
  .compact .tile:focus {
    opacity: 1;
  }
  /* The ring: white, with a brighter light travelling round it, as the
     console's selection (one lap every 4 s). Large, on the selected tile;
     compact, on the highlighted one. */
  .rail:not(.compact) .tile.on::after,
  .compact .tile:focus::after {
    content: "";
    position: absolute;
    inset: -7px;
    border-radius: 15px;
    padding: 3px;
    pointer-events: none;
    background: conic-gradient(
      from var(--ps-angle),
      rgba(255, 255, 255, 0.78) 0deg,
      rgba(255, 255, 255, 0.78) 200deg,
      #fff 265deg,
      rgba(255, 255, 255, 0.78) 330deg
    );
    -webkit-mask:
      linear-gradient(#000 0 0) content-box,
      linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    mask:
      linear-gradient(#000 0 0) content-box,
      linear-gradient(#000 0 0);
    mask-composite: exclude;
    animation:
      ps-fade 150ms var(--ps-ease) 50ms both,
      ps-ring-lap 4s linear infinite;
  }
  .compact .tile:focus::after {
    inset: -5px;
    border-radius: 12px;
  }
  @keyframes ps-ring-lap {
    to {
      --ps-angle: 360deg;
    }
  }
  .tile:focus-visible {
    outline-color: var(--ink);
  }
  .compact .tile:focus-visible {
    outline-color: transparent;
  }
  .tile.has-icon {
    background: #000;
  }
  img {
    width: 100%;
    height: 100%;
    border-radius: inherit;
    object-fit: cover;
  }
  .short {
    font-weight: 800;
    font-size: 30px;
    letter-spacing: 0.04em;
    transition: font-size var(--morph);
  }
  .on .short {
    font-size: 36px;
  }
  .compact .short,
  .compact .on .short {
    font-size: 18px;
  }
  /* No edge: a soft top-lit gradient, as the console's own tiles. */
  .end {
    background: linear-gradient(rgba(74, 76, 86, 0.82), rgba(30, 31, 36, 0.86));
  }
  /* The icons size with their tile. */
  .end :global(svg) {
    width: 44px;
    height: 44px;
    transition:
      width var(--morph),
      height var(--morph);
  }
  .end.on :global(svg) {
    width: 52px;
    height: 52px;
  }
  .compact .end :global(svg) {
    width: 30px;
    height: 30px;
  }
  .badge {
    position: absolute;
    top: 12px;
    right: 12px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 2px solid var(--floor);
    background: var(--ink-faint);
    transition:
      top var(--morph),
      right var(--morph),
      width var(--morph),
      height var(--morph);
  }
  .compact .badge {
    top: 6px;
    right: 6px;
    width: 10px;
    height: 10px;
  }
  .badge.warn {
    background: var(--status-warn);
  }
  @media (prefers-reduced-motion: reduce) {
    .track,
    .tile,
    .short,
    .badge,
    .end :global(svg) {
      transition: none;
    }
  }
</style>
