<script lang="ts">
  import IconDownload from "@tabler/icons-svelte/icons/download";
  import type { SettingsPage } from "$lib/state/routes";
  import Avatar from "$lib/console/Avatar.svelte";
  import { profiles } from "$lib/state/profiles.svelte";
  import Mark from "./Mark.svelte";
  import WindowControls from "./WindowControls.svelte";

  // The top row of every screen but a game's setup, in the console design
  // language: the Afterhours mark and name on the left (where a console puts
  // its user; the driver belongs to the game), the profile and time on the right, then
  // the window's own buttons. Settings and About are on the home's row
  // (its Settings tile), so the middle holds one icon, and only while there
  // is something to it: Downloads, as the console's, with its dot, when an
  // update can be had or is under way. The keys and a controller reach it
  // with Up from a screen's top edge (`data-nav-top`, console/focus.ts) and
  // leave it with Down.
  let {
    onNavigate,
    onDownloads,
    onProfiles,
    waiting = false,
    bare = false,
    choosing = false,
  }: {
    onNavigate: (view: "home" | "settings", page?: SettingsPage | null) => void;
    /** Open Downloads (components/Downloads.svelte). */
    onDownloads: () => void;
    onProfiles: () => void;
    /** Something in Downloads waits: an update that can be had or is under way. */
    waiting?: boolean;
    /** A game's pages: no Afterhours mark and no clock, only the icons. */
    bare?: boolean;
    /** Choosing a profile, as the console's user screen: the mark and the clock, nothing to open. */
    choosing?: boolean;
  } = $props();

  let now = $state(new Date());
  $effect(() => {
    const timer = setInterval(() => (now = new Date()), 10_000);
    return () => clearInterval(timer);
  });
  let time = $derived(now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
</script>

<header data-tauri-drag-region>
  {#if choosing}
    <span class="brand">
      <span class="badge"><Mark height={11} /></span>
      <span class="name">Afterhours</span>
    </span>
  {:else if !bare}
    <button type="button" class="brand" onclick={() => onNavigate("home")} aria-label="Games">
      <span class="badge"><Mark height={11} /></span>
      <span class="name">Afterhours</span>
    </button>
  {:else}
    <span class="brand" aria-hidden="true"></span>
  {/if}

  <div class="icons">
    {#if waiting && !choosing}
      <button
        type="button"
        class="icon"
        data-nav-top
        aria-haspopup="dialog"
        aria-label="Downloads, an update is ready"
        onclick={onDownloads}
      >
        <IconDownload size={19} stroke={2.4} aria-hidden="true" />
        <span class="tip" aria-hidden="true">Downloads</span>
        <span class="ping" aria-hidden="true"></span>
      </button>
    {/if}
  </div>

  <div class="right">
    {#if profiles.active && !choosing}
      <button
        type="button"
        class="icon"
        data-nav-top
        onclick={onProfiles}
        aria-label={"Your profile, " + profiles.active.name}
      >
        <Avatar
          src={profiles.active.image}
          name={profiles.active.picture}
          color={profiles.active.picture}
          size={30}
        />
        <span class="tip" aria-hidden="true">Profile · {profiles.active.name}</span>
      </button>
    {/if}
    {#if !bare}<span class="time">{time}</span>{/if}
  </div>
  <!-- The window's own buttons sit in the corner, off the design's row. -->
  <div class="window"><WindowControls /></div>
</header>

<style>
  header {
    position: relative;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    padding: 26px 70px 0 67px;
    min-height: 44px;
  }
  .brand {
    justify-self: start;
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .badge {
    width: 31px;
    height: 31px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--ink);
  }
  .badge :global(path:first-child) {
    fill: var(--on-ink);
  }
  .name {
    font-size: 13px;
    font-weight: 500;
  }
  .icons {
    display: flex;
    gap: 15px;
  }
  .icon {
    position: relative;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    color: var(--ink);
  }
  .icon:hover {
    background: var(--hover);
  }
  /* Highlighted with the keys or a controller: the console's ring, on
     :focus as the kit's items are (a controller moves the highlight
     without the browser calling it keyboard focus). */
  .icon:focus {
    outline: none;
    background: var(--ps-focus-fill, rgba(255, 255, 255, 0.07));
    box-shadow: 0 0 0 1.5px var(--ps-focus-line, rgba(255, 255, 255, 0.5));
  }
  /* The console names a top-row icon in a small label under it while it
     is pointed at, in place of a tooltip. */
  .tip {
    position: absolute;
    top: calc(100% + 8px);
    left: 50%;
    padding: 4px 9px;
    border-radius: 5px;
    background: rgba(28, 30, 35, 0.95);
    color: var(--ps-text, #f2f2f3);
    font-size: 12px;
    white-space: nowrap;
    opacity: 0;
    translate: -50% 0;
    transform: translateY(-4px);
    pointer-events: none;
    transition:
      opacity 120ms ease-out,
      transform 160ms ease-out;
  }
  .icon:hover .tip,
  .icon:focus .tip {
    opacity: 1;
    transform: translateY(0);
    transition-delay: 250ms;
  }
  .ping {
    position: absolute;
    top: 6px;
    right: 6px;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--play);
  }
  .window {
    position: absolute;
    top: 2px;
    right: 4px;
    transform: scale(0.8);
    transform-origin: top right;
    opacity: 0.75;
  }
  .window:hover,
  .window:focus-within {
    opacity: 1;
  }
  .right {
    justify-self: end;
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .right .tip {
    left: auto;
    right: 0;
    translate: none;
  }
  .time {
    font-size: 16px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
</style>
