<script lang="ts">
  import { untrack, onMount } from "svelte";
  import { inTauri, invoke } from "$lib/api/tauri";
  import Mark from "$lib/components/Mark.svelte";
  import { reducedMotion } from "$lib/state/motion";
  import Backdrop from "$lib/components/Backdrop.svelte";
  import ConsoleBackdrop from "$lib/console/ConsoleBackdrop.svelte";
  import ArtWash from "$lib/components/ArtWash.svelte";
  import Downloads from "$lib/components/Downloads.svelte";
  import { addPage } from "$lib/views/add/page.svelte";
  import GamePage from "$lib/components/GamePage.svelte";
  import HintBar from "$lib/components/HintBar.svelte";
  import Stage from "$lib/components/Stage.svelte";
  import TopBar from "$lib/components/TopBar.svelte";
  import UpdateBanner from "$lib/components/UpdateBanner.svelte";
  import Notification from "$lib/console/Notification.svelte";
  import { startPad } from "$lib/console/input.svelte";
  import { GAMES, SOURCES } from "$lib/games/registry";
  import { components } from "$lib/state/components.svelte";
  import { downloadSections, somethingWaits } from "$lib/state/downloads";
  import { gameState, railEnds, type ShownGame } from "$lib/state/games";
  import { launcher } from "$lib/state/launcher.svelte";
  import { library } from "$lib/state/library.svelte";
  import { sampleMode } from "$lib/state/preview";
  import { router } from "$lib/state/router.svelte";
  import { updater } from "$lib/state/updater.svelte";
  import AddGame from "$lib/views/AddGame.svelte";
  import Home from "$lib/views/Home.svelte";
  import Kit from "$lib/views/Kit.svelte";
  import PlayerProfile from "$lib/views/PlayerProfile.svelte";
  import Profiles from "$lib/views/Profiles.svelte";
  import type { Profiles as ProfileRegistry } from "$lib/state/profiles";
  import { profiles } from "$lib/state/profiles.svelte";
  import Settings from "$lib/views/Settings.svelte";

  // The launcher's shell. It shows the games in the registry
  // ($lib/games/registry) and knows none of them by name: a game's screens,
  // hub, Play, notifications and setup are its module's (docs/GAME-MODULES.md).

  // The console design is drawn at 1280 × 720 and, like a television
  // interface, scales with the window: everything keeps its place and size
  // relative to the screen. The scale fits the width, or the height when the
  // window is wider than 16:9; a taller window gets more room at the bottom.
  const DESIGN = { width: 1280, height: 720 };
  let innerWidth = $state(typeof window === "undefined" ? DESIGN.width : window.innerWidth);
  let innerHeight = $state(typeof window === "undefined" ? DESIGN.height : window.innerHeight);
  let scale = $derived(Math.min(innerWidth / DESIGN.width, innerHeight / DESIGN.height) || 1);
  // A window taller than 16:9 keeps the top row and the key hints on its
  // edges and centres the middle of the design (tab row, tiles, name,
  // numbers) as one block: half the extra height goes above it.
  let lift = $derived(Math.max(0, innerHeight / scale - DESIGN.height) / 2);

  // The launcher's own settings first, then each game loads what it needs.
  $effect(() => {
    untrack(() => {
      void profiles.load();
      void launcher.load();
    });
  });

  let intro = $state(true);
  onMount(() => {
    if (reducedMotion()) intro = false;
    // It covers the window, so it never depends on its animation ending.
    const timer = setTimeout(() => (intro = false), 1500);
    return () => clearTimeout(timer);
  });
  async function saveProfiles(next: ProfileRegistry) {
    // What each game stopped for the switch, put back if it does not happen.
    const undo: (() => Promise<void>)[] = [];
    try {
      if (inTauri && profiles.active && next.active !== profiles.data.active) {
        if (components.working || updater.holdsPlay)
          throw new Error("Wait for the current update to finish.");
        for (const game of GAMES) {
          if (!game.beforeProfileSwitch) continue;
          if (game.resumeProfile) undo.push(() => game.resumeProfile!());
          await game.beforeProfileSwitch();
        }
      }
      await profiles.save(next);
    } catch (e) {
      if (!profiles.needsRestart) await Promise.allSettled(undo.map((resume) => resume()));
      throw e;
    }
  }

  let managingProfiles = $state<"choose" | "edit" | null>(null);
  let showProfiles = $derived(
    router.route.view !== "kit" &&
      (!profiles.loaded || !profiles.active || managingProfiles || profiles.needsRestart),
  );
  let gamesStarted = false;
  $effect(() => {
    if (gamesStarted || !launcher.loaded || !profiles.active || profiles.needsRestart) return;
    gamesStarted = true;
    untrack(() => {
      library.restorePreview(profiles.active!.id);
      for (const game of GAMES) void game.start();
      updater.start();
      components.start();
    });
  });
  let diagnosticWarning = $state<string | null>(null);
  $effect(() => {
    if (!inTauri) return;
    let disposed = false;
    const check = () =>
      void invoke<string | null>("diagnostic_warning")
        .then((value) => {
          if (!disposed) diagnosticWarning = value;
        })
        .catch(() => {});
    check();
    const timer = setInterval(check, 15000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  });

  // The support line counts opens once a game has been added, which a game
  // knows only after it has read its own settings.
  let counted = false;
  $effect(() => {
    if (counted || !launcher.loaded || !GAMES.some((game) => library.isAdded(game))) return;
    counted = true;
    untrack(() => void launcher.countOpen());
  });

  // The launcher starts with no games: the home shows Add until a game's
  // setup has finished. A game's page opens only for an added game.
  let games = $derived<ShownGame[]>(
    GAMES.filter((game) => library.isAdded(game)).map((game) => ({
      ...game,
      state: gameState({
        gameChosen: game.installed || !inTauri,
        updating: updater.holdsPlay,
      }),
    })),
  );
  let selected = $derived(games[library.picked] ?? null);
  let route = $derived(router.route);
  // The game whose page is open, when it is an added one.
  let pageGame = $derived(
    route.view === "game" ? (games.find((game) => game.id === route.game) ?? null) : null,
  );
  // The game being set up: any supported one.
  let setupGame = $derived(
    route.view === "setup" ? (GAMES.find((game) => game.id === route.game) ?? null) : null,
  );
  // A game's page before its game is added (or has read its settings) is
  // the home; the page shows once the game is there.
  let view = $derived(
    (route.view === "game" && !pageGame) || (route.view === "setup" && !setupGame)
      ? "home"
      : route.view,
  );
  let section = $derived(
    pageGame ? (pageGame.sections.find((s) => s.id === route.section) ?? null) : null,
  );
  let setup = $derived(view === "setup");
  let gameView = $derived(view === "game");

  // A controller drives the window as the keys do, from the start.
  $effect(() => startPad());

  // The home's row ends with Add (while a supported game is still to be
  // added) and Settings: the launcher's own pages, in place of a tab row.
  let ends = $derived(railEnds(games.length, GAMES.length));
  let homeEnd = $derived(
    view === "home" && !selected ? (ends[library.picked - games.length] ?? null) : null,
  );

  // The console background shows everywhere but on a game's tile of the
  // home (its art and animation) and the component kit (its own copy). On
  // the home's Add and Settings tiles it fades in, full, as on their pages.
  let consoleShown = $derived(
    view !== "kit" && !(view === "home" && games.length > 0 && homeEnd === null),
  );

  // Cross on one of the home's tiles: the game's hub, Add or Settings.
  function onOpen(index: number) {
    library.picked = index;
    if (index < games.length) library.hub = true;
    else router.go(ends[index - games.length] === "add" ? "add" : "settings");
  }

  // The art behind Add a game's open page.
  let addCover = $derived(
    view === "add" ? (GAMES.find((game) => game.id === addPage.game)?.cover ?? null) : null,
  );

  // The keys each screen answers to, along the bottom, as the console design
  // shows its buttons. Those with an action are buttons for the mouse too.
  let hints = $derived(
    view === "home"
      ? selected && library.hub
        ? [
            { key: "Enter", label: "Select" },
            { key: "Esc", label: "Back", action: () => (library.hub = false) },
            { key: "O", label: "Options", action: () => router.game(selected.id) },
          ]
        : selected
          ? [
              { key: "Enter", label: "Open", action: () => onOpen(library.picked) },
              { key: "O", label: "Options", action: () => router.game(selected.id) },
            ]
          : [
              {
                key: "Enter",
                label: homeEnd === "settings" ? "Settings" : "Add a Game",
                action: () => onOpen(library.picked),
              },
            ]
      : pageGame
        ? [
            { key: "Enter", label: "Select" },
            { key: "Esc", label: "Back", action: () => leaveGame(pageGame!.id) },
            { key: "P", label: pageGame.play.label, action: () => pageGame.play.run() },
            // A section with pages has tabs across the top: the shoulders switch them.
            ...(section?.subs ? [{ key: "Q E", label: "Tabs" }] : []),
          ]
        : view === "player"
          ? [
              { key: "Enter", label: "Select" },
              { key: "Esc", label: "Back", action: () => router.leavePlayer() },
              { key: "Q E", label: "Tabs" },
            ]
          : [{ key: "Esc", label: "Back", action: () => router.go("home") }],
  );

  // Downloads, behind the top row's icon: the launcher and each game's
  // components, what each is at and what can be had for it.
  let downloadsOpen = $state(false);
  let downloads = $derived(
    downloadSections({
      launcher: {
        version: launcher.info?.launcher_version ?? null,
        phase: updater.phase,
        candidate: updater.candidate,
        offer: updater.offer,
        canInstall: updater.canInstall,
        message: updater.message,
        progress: updater.progress,
        checkedAt: updater.checkedAt,
      },
      games: GAMES.map((game) => ({
        id: game.id,
        name: game.name,
        sources: SOURCES[game.id] ?? [],
        versions: Object.fromEntries(
          (SOURCES[game.id] ?? []).map((source) => [
            source.id,
            components.version(game.id, source.id),
          ]),
        ),
        updates: Object.fromEntries(
          (SOURCES[game.id] ?? []).map((source) => [
            source.id,
            components.state(game.id, source.id),
          ]),
        ),
      })),
    }),
  );

  // Keep the game selected on Home and return to the page that opened it.
  function leaveGame(id: string) {
    library.picked = Math.max(
      0,
      games.findIndex((game) => game.id === id),
    );
    router.leaveGame();
  }
</script>

<svelte:window bind:innerWidth bind:innerHeight />

<div
  class="window"
  style:zoom={scale}
  style:width="{innerWidth / scale}px"
  style:height="{innerHeight / scale}px"
  style:--centre="{lift}px"
>
  <!-- The window's background, one layer for every screen. The console's
       moving settings background stays the same instance from screen to
       screen, so its light and particles never start over; screens only
       fade it in or out, or lay a game's art under or over it. -->
  <div class="layers">
    {#if view === "home" && games.length > 0}
      <!-- The abstract animation loops behind the home; a selected game's
           art fades in over it. -->
      <Backdrop
        side
        ambient
        art={selected?.art ?? null}
        tint={selected?.tint ?? null}
        hub={library.hub && selected !== null}
      />
    {:else if pageGame && gameView}
      <!-- A game's page: its art under the settings background, which is
           faded so the art shows through. -->
      <Backdrop art={pageGame.art} />
    {/if}
    <div class="console" class:shown={showProfiles || consoleShown}>
      <ConsoleBackdrop over={!showProfiles && gameView && homeEnd === null} />
    </div>
    {#if !showProfiles && setupGame?.cover}
      <ArtWash src={setupGame.cover} />
    {:else if !showProfiles && addCover}
      <ArtWash src={addCover} />
    {/if}
  </div>
  {#if showProfiles || (!setup && view !== "kit")}
    <TopBar
      choosing={Boolean(showProfiles)}
      onNavigate={(v, page) => router.go(v, page)}
      onProfiles={() => router.go("player")}
      onDownloads={() => (downloadsOpen = true)}
      waiting={somethingWaits(downloads) || downloadsOpen}
      bare={gameView && !showProfiles}
    />
  {/if}

  {#if !inTauri}
    <!-- Browser preview only: a small note in the corner. -->
    <p class="preview" role="note">
      {#if sampleMode}
        Sample data · browser preview
      {:else}
        Browser preview · run <code>pnpm tauri dev</code> for the window, or add
        <code>?sample</code>
      {/if}
    </p>
  {/if}
  {#if downloadsOpen && !showProfiles}
    <Downloads sections={downloads} onClose={() => (downloadsOpen = false)} />
  {/if}
  <!-- Questions a game asks over the whole window. -->
  {#each GAMES as game (game.id)}
    {#if profiles.active && game.Prompts}
      {@const Prompts = game.Prompts}
      <div class="prompt-layer"><Prompts /></div>
    {/if}
  {/each}
  <!-- What the launcher and its games have to say, as console notifications
       at the top right, newest on top. -->
  <div class="ps-notifications" aria-live="polite">
    {#if !showProfiles && !setup && updater.bannerVisible}<UpdateBanner />{/if}
    {#if diagnosticWarning}<Notification title="Diagnostics could not be saved" kind="warn"
        >{diagnosticWarning}</Notification
      >{/if}
    {#if launcher.error}
      <Notification title="Something went wrong" kind="warn">{launcher.error}</Notification>
    {/if}
    {#each GAMES as game (game.id)}
      {#if profiles.active && game.Notices}
        {@const Notices = game.Notices}
        <Notices />
      {/if}
    {/each}
  </div>

  {#if showProfiles}
    <Profiles
      editActive={managingProfiles === "edit"}
      onSave={saveProfiles}
      onDone={() => {
        if (!managingProfiles) router.go("home");
        managingProfiles = null;
      }}
    />
  {:else if view === "kit"}
    <Kit />
  {:else if setupGame && setup}
    {@const Setup = setupGame.Setup}
    <Setup
      onDone={() => {
        library.picked = Math.max(
          0,
          games.findIndex((g) => g.id === setupGame.id),
        );
        router.go("home");
      }}
      onCancel={() => router.go(games.length > 0 ? "home" : "add")}
    />
  {:else if pageGame && section && gameView}
    {@const Screen = section.screen}
    <GamePage
      game={pageGame}
      section={section.id}
      onSection={(id) => router.game(pageGame.id, id)}
      onBack={() => leaveGame(pageGame.id)}
    >
      <!-- Changing section: the old one fades out, the new one rises 8px as
           its panels fade in (Stage, staggerIn). -->
      <Stage key={section.id} rise={8}>
        <Screen />
      </Stage>
    </GamePage>
    <HintBar {hints} />
  {:else}
    <Stage key={view} rise={8}>
      {#if view === "add"}
        <AddGame />
      {:else if view === "settings"}
        <Settings />
      {:else if view === "player" && profiles.active}
        <PlayerProfile
          person={profiles.active}
          {games}
          onEdit={() => (managingProfiles = "edit")}
          onSwitch={() => (managingProfiles = "choose")}
        />
      {:else}
        <Home {games} {ends} {onOpen} onOptions={(game) => router.game(game.id)} />
      {/if}
    </Stage>
    <HintBar {hints} />
  {/if}
  {#if intro && view !== "kit"}
    <div class="intro" aria-hidden="true" onanimationend={() => (intro = false)}>
      <Mark height={50} />
    </div>
  {/if}
</div>

<style>
  @keyframes arrival {
    0%,
    28% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
  .window {
    position: relative;
    display: flex;
    flex-direction: column;
    /* Clip, not hidden: moving the highlight scrolls the nearest scroll
       box into view, and the window itself must never be one. */
    overflow: clip;
  }
  /* The backdrop is the first child and stays absolute; everything after
     it stacks above the art. */
  .window > :global(:not(:first-child)) {
    position: relative;
    z-index: 1;
  }
  /* The mark on opening covers the window. It follows the rule above, which
     would otherwise give it a place in the column and squeeze the page. */
  .window > .intro {
    position: absolute;
    inset: 0;
    z-index: 60;
    display: grid;
    place-items: center;
    pointer-events: none;
    background: var(--graphite);
    animation: arrival 560ms var(--ease-out) both;
  }
  /* The top row and the hints keep their height; only the page between
     them gives way when its content is taller. */
  .window > :global(header),
  .window > :global(nav),
  .window > :global(footer) {
    flex-shrink: 0;
  }
  .layers {
    position: absolute;
    inset: 0;
  }
  .console {
    position: absolute;
    inset: 0;
    opacity: 0;
    transition: opacity 420ms ease;
  }
  .console.shown {
    opacity: 1;
  }
  /* Layers over the page keep their own place. */
  .window > .preview,
  .window > .ps-notifications {
    position: absolute;
    z-index: 30;
  }
  /* A game's prompt covers the window instead of taking a place in it;
     with nothing to ask it is empty and lets everything through. */
  .window > .prompt-layer {
    position: fixed;
    inset: 0;
    z-index: 20;
  }
  .window > .prompt-layer:empty {
    display: none;
  }
  .preview {
    position: absolute;
    z-index: 30;
    right: 16px;
    bottom: 12px;
    margin: 0;
    padding: 5px 10px;
    border-radius: var(--ps-radius);
    background: rgba(0, 0, 0, 0.45);
    color: var(--ps-soft);
    font-size: 11px;
    pointer-events: none;
  }
  code {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: 14px;
  }
</style>
