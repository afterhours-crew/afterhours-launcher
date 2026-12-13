<script lang="ts" module>
  let returnToStory = false;
</script>

<script lang="ts">
  import "$lib/console/console.css";
  import IconCar from "@tabler/icons-svelte/icons/car";
  import IconDots from "@tabler/icons-svelte/icons/dots";
  import IconFlag3 from "@tabler/icons-svelte/icons/flag-3";
  import IconHistory from "@tabler/icons-svelte/icons/history";
  import IconPlay from "@tabler/icons-svelte/icons/player-play-filled";
  import IconPuzzle from "@tabler/icons-svelte/icons/puzzle";
  import IconServer2 from "@tabler/icons-svelte/icons/server-2";
  import IconStop from "@tabler/icons-svelte/icons/player-stop-filled";
  import type { ModsReport } from "./api/types";
  import { driverIdentity, driverPicture } from "./state/driver-picture";
  import Avatar from "$lib/console/Avatar.svelte";
  import ModIcon from "./components/ModIcon.svelte";
  import { featureReady } from "./state/capabilities";
  import { carName } from "./state/cars";
  import UpdateStrip from "$lib/components/UpdateStrip.svelte";
  import { FACTS, NAME } from "./about";
  import { lastSession } from "./state/garage";
  import { activeMods, builtModCount } from "./state/mods";
  import { fetchMods } from "./state/modsload";
  import { launch } from "./state/launch.svelte";
  import { driverCard } from "./state/profile";
  import { current, records } from "./state/records.svelte";
  import { go, ID, type LogsSection, type ProfileSection, type Section } from "./nav";
  import { session } from "./state/session.svelte";
  import { storySummary } from "./state/story";
  import { reducedMotion } from "$lib/state/motion";
  import { followStory } from "./state/story-follow.svelte";

  // A game's hub, as the console's: under the home's row of tiles, shrunk
  // to small icons at the top (GameRail, compact; Home.svelte), the game:
  // its name, Play, and cards for what is worth knowing before playing (the
  // driver, the story, the last session, the server, the car). A card opens
  // that section of the game's page; Options (O, the Menu button) opens the
  // page itself. It fades in, and changes with the game selected in the row.
  const restoreStory = returnToStory;
  returnToStory = false;
  function openStory() {
    returnToStory = true;
    go("profile", "story");
  }
  let model = $derived(launch.model);

  let profile = $derived(current(records.profile));
  let card = $derived(profile ? driverCard(profile, new Date()) : null);
  let car = $derived(profile?.cars?.find((c) => c.location === "active") ?? null);
  let sessions = $derived(current(records.sessions)?.sessions ?? null);
  let last = $derived(lastSession(session.status, sessions, new Date()));

  followStory();
  let story = $derived(current(records.story));
  let summary = $derived(story ? storySummary(story) : null);
  let storyLine = $derived.by(() => {
    if (!featureReady(session.info?.server, "story")) return "Not read yet";
    if (!summary) return "Reading…";
    if (summary.percent !== null) return `Prologue · ${summary.percent}%`;
    return summary.complete ? "Prologue complete" : "Prologue";
  });

  // Mods, once the game folder has a Frosty pack: the pack the game plays
  // with and its mods' pictures in an overlapping row of circles, as the
  // console stacks the friends who play a game. Nothing is shown without
  // packs, or when they cannot be read.
  let mods = $state<ModsReport | null>(null);
  $effect(() => {
    void session.settings.game_dir;
    fetchMods().then(
      (report) => (mods = report),
      () => (mods = null),
    );
  });
  let picked = $derived(
    featureReady(session.info?.server, "mod-play") ? session.settings.mod_pack : null,
  );
  let active = $derived(mods ? activeMods(mods, picked) : null);

  let serverState = $derived(model.stateLine.split(" · ")[0] ?? model.stateLine);
  let live = $derived(model.play.action === "stop");

  const open =
    (section: Section, page: ProfileSection | LogsSection | null = null) =>
    () =>
      go(section, page);

  // The hub scrolls when it holds more than fits. The highlight scrolls it
  // (focus.ts, reveal: Play's row is its first item, so its top shows); when
  // the highlight leaves for the small row above, its top shows again too.
  let body: HTMLElement | undefined = $state();
  let scrolled = $state(false);
  let more = $state(false);
  // Which edges have content past them: each such edge fades out.
  function edges() {
    if (!body) return;
    scrolled = body.scrollTop > 0;
    more = body.scrollTop + body.clientHeight < body.scrollHeight - 1;
  }
  $effect(() => {
    if (!body) return;
    const watch = new ResizeObserver(edges);
    watch.observe(body);
    for (const child of body.children) watch.observe(child);
    edges();
    return () => watch.disconnect();
  });
  // After the highlight's own scroll (focus.ts, reveal), which would
  // otherwise cut a smooth scroll short.
  function toTop() {
    requestAnimationFrame(() => {
      if (body && body.scrollTop > 0)
        body.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
    });
  }
  function focusout(event: FocusEvent) {
    const next = event.relatedTarget as Node | null;
    if (!next || !body?.contains(next)) toTop();
  }

  const play = () => launch.play();
</script>

<section
  class="body ah-on-art"
  aria-label={NAME}
  class:above={scrolled}
  class:below={more}
  bind:this={body}
  data-reveal-margin="24"
  onscroll={edges}
  onfocusout={focusout}
>
  <h1>{NAME}</h1>
  <p class="facts">{FACTS}</p>

  <!-- This game's own updates (its server): on offer, under way, or why
       one waits; above Play, where it is started and followed. -->
  <UpdateStrip game={ID} />

  <div class="actions">
    <button
      type="button"
      class="play"
      data-nav
      data-nav-default={!restoreStory || undefined}
      disabled={!model.play.action || model.play.disabled}
      aria-busy={model.play.busy || undefined}
      onclick={play}
    >
      {#if live}<IconStop size={20} aria-hidden="true" />{:else}<IconPlay
          size={20}
          aria-hidden="true"
        />{/if}
      {model.play.label}
    </button>
    <button type="button" class="more" data-nav aria-label="Game options" onclick={open("garage")}>
      <IconDots size={24} aria-hidden="true" />
    </button>
    <p class="state">{model.play.reason ?? model.stateLine}</p>
  </div>

  <h2 class="heading" id="hub-glance">At a glance</h2>
  <div class="cards" role="group" aria-labelledby="hub-glance" data-nav-group>
    <button type="button" class="card" data-nav onclick={open("profile", "overview")}>
      <span class="label">Driver</span>
      <span class="main driver">
        <Avatar
          src={driverPicture()}
          name={driverIdentity()?.name ?? card?.name ?? "Driver"}
          color={driverIdentity()?.picture}
          size={40}
        />
        <span class="value">{driverIdentity()?.name ?? card?.name ?? "No save yet"}</span>
      </span>
      <span class="sub">REP level {card?.level ?? "–"} · {card?.bank ?? "–"}</span>
    </button>
    <button
      type="button"
      class="card"
      data-nav
      data-nav-default={restoreStory || undefined}
      onclick={openStory}
    >
      <span class="label"><IconFlag3 size={15} aria-hidden="true" />Story</span>
      <span class="value">{storyLine}</span>
      <span class="sub"
        >{summary?.next && !summary.complete
          ? `Next: ${summary.next}`
          : summary?.complete
            ? "Main story open in game"
            : "Prologue objectives"}</span
      >
    </button>
    <button type="button" class="card" data-nav onclick={open("logs", "sessions")}>
      <span class="label"
        ><IconHistory size={15} aria-hidden="true" />{last?.title ?? "Last session"}</span
      >
      <span class="value">{last?.state ?? "None yet"}</span>
      <span class="sub">{last?.when ?? "Sessions and logs"}</span>
    </button>
    <button type="button" class="card" data-nav onclick={open("server")}>
      <span class="label"><IconServer2 size={15} aria-hidden="true" />Server</span>
      <span class="value">{serverState}</span>
      <span class="sub">{model.title}</span>
    </button>
    <button type="button" class="card" data-nav onclick={open("garage")}>
      <span class="label"><IconCar size={15} aria-hidden="true" />Garage</span>
      <span class="value">{car ? carName(car) : "No car yet"}</span>
      <span class="sub">{profile?.cars ? `${profile.cars.length} cars` : "Your cars"}</span>
    </button>
    {#if active}
      <button type="button" class="card" data-nav onclick={open("mods")}>
        <span class="label"><IconPuzzle size={15} aria-hidden="true" />Pack for next session</span>
        {#if active.pack}
          <span class="main stack" aria-hidden="true">
            {#each active.mods as mod, i (mod.key)}<span
                class="dot"
                style="z-index: {active.mods.length - i + 1}"
                ><ModIcon icon={mod.details?.icon} name={mod.title} /></span
              >{/each}
            {#if active.more > 0}<span class="dot more">+{active.more}</span>{/if}
          </span>
          <span class="sub">{active.pack.name} · {builtModCount(active.pack)}</span>
        {:else}
          <span class="value">{picked ?? "No pack selected"}</span>
          {#if picked}<span class="sub">Pack unavailable</span>{/if}
        {/if}
      </button>
    {/if}
  </div>
</section>

<style>
  /* The hub scrolls on its own under the small row, which stays put, so
     it can hold more than fits; moving the highlight scrolls it (focus.ts,
     reveal) and the room at the bottom keeps the last card's ring clear.
     Its box starts 16 px below the row, so what scrolls up never reaches
     the row; an edge with content past it fades out over 16 px (the
     highlight is kept 24 px inside, clear of the fades). */
  .body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    margin-top: 16px;
    padding: 2px 69px 24px;
    display: flex;
    flex-direction: column;
    animation: ps-fade 320ms var(--ps-ease) 80ms both;
  }
  h1 {
    margin: 0;
    font-size: 40px;
    line-height: 1.1;
    font-weight: 500;
  }
  .facts {
    margin: 8px 0 0;
    font-size: 15px;
    color: rgba(255, 255, 255, 0.78);
  }
  .actions {
    margin-top: 26px;
    display: flex;
    align-items: center;
    gap: 14px;
  }
  /* Play, as the console's: wide and translucent, white when highlighted. */
  .play {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-width: 230px;
    height: 54px;
    padding: 0 30px;
    border-radius: 12px;
    background: linear-gradient(rgba(255, 255, 255, 0.2), rgba(255, 255, 255, 0.12));
    color: var(--ps-text);
    font-size: 18px;
    font-weight: 500;
    transition:
      transform 160ms var(--ps-ease),
      box-shadow 160ms var(--ps-ease);
  }
  .more {
    width: 54px;
    height: 54px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: linear-gradient(rgba(255, 255, 255, 0.2), rgba(255, 255, 255, 0.12));
    color: var(--ps-text);
    transition:
      transform 160ms var(--ps-ease),
      box-shadow 160ms var(--ps-ease);
  }
  .play:focus,
  .more:focus {
    background: #fff;
    color: #111;
    text-shadow: none;
    transform: scale(1.04);
    box-shadow: 0 8px 30px rgba(255, 255, 255, 0.16);
  }
  .state {
    margin: 0 0 0 8px;
    font-size: 14px;
    color: rgba(255, 255, 255, 0.78);
  }
  .play:disabled {
    color: var(--ps-dim);
    background: rgba(255, 255, 255, 0.06);
  }
  /* The cards under Play, as the console's activity cards: no edge, a
     soft top-lit gradient. */
  /* The cards' title, as the console's hub titles its rows: soft, as a
     section label, lined up with the cards. */
  .heading {
    margin: 22px 0 8px;
    font-size: var(--ps-section-font);
    font-weight: 400;
    line-height: 18px;
    color: var(--ps-soft);
  }
  .body > :global(*) {
    flex-shrink: 0;
  }
  .body.above {
    --fade-top: 16px;
  }
  .body.below {
    --fade-bottom: 16px;
  }
  .body.above,
  .body.below {
    -webkit-mask-image: linear-gradient(
      to bottom,
      transparent,
      #000 var(--fade-top, 0px),
      #000 calc(100% - var(--fade-bottom, 0px)),
      transparent
    );
    mask-image: linear-gradient(
      to bottom,
      transparent,
      #000 var(--fade-top, 0px),
      #000 calc(100% - var(--fade-bottom, 0px)),
      transparent
    );
  }
  .cards {
    display: grid;
    /* At most four to a row; more cards start a new row. */
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 14px;
  }
  .card {
    position: relative;
    height: 112px;
    padding: 14px 16px;
    border-radius: 10px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: space-between;
    gap: 6px;
    text-align: left;
    color: var(--ps-text);
    text-shadow: none;
    background: linear-gradient(rgba(58, 60, 68, 0.86), rgba(28, 29, 34, 0.92));
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
    transition: transform 200ms var(--ps-ease);
  }
  .label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--ps-soft);
  }
  .value {
    font-size: 17px;
    line-height: 1.25;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
  }
  .main.driver {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  /* Circles overlapping left over right, each ringed in the card's colour
     so the edges read, as the console's stacked avatars. */
  .stack {
    display: flex;
    align-items: center;
    padding-left: 2px;
  }
  .dot {
    position: relative;
    flex: 0 0 auto;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    overflow: hidden;
    box-shadow: 0 0 0 2px rgb(36, 37, 43);
  }
  .dot + .dot {
    margin-left: -10px;
  }
  .dot.more {
    display: grid;
    place-items: center;
    font-size: 12px;
    font-weight: 500;
    background: var(--ps-surface);
  }
  .sub {
    font-size: 12px;
    color: var(--ps-soft);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }
  .card:focus {
    transform: scale(1.04);
  }
  /* The highlighted card: the white ring with its travelling light, as on
     the home's row. */
  .card:focus::after {
    content: "";
    position: absolute;
    inset: -6px;
    border-radius: 14px;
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
      hub-lap 4s linear infinite;
  }
  @keyframes hub-lap {
    to {
      --ps-angle: 360deg;
    }
  }
  .body :global([data-nav]:focus-visible) {
    outline: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .body {
      animation: none;
    }
  }
</style>
