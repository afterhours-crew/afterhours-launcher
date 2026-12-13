<script lang="ts">
  import { untrack } from "svelte";
  import IconCheck from "@tabler/icons-svelte/icons/check";
  import IconX from "@tabler/icons-svelte/icons/x";
  import { inTauri, pickFolder } from "$lib/api/tauri";
  import { api, preflightFromResult } from "./api/tauri";
  import type { Preflight } from "./api/types";
  import Button from "$lib/console/Button.svelte";
  import { highlight, navScope } from "$lib/console/focus";
  import InfoRow from "$lib/console/InfoRow.svelte";
  import Notice from "$lib/console/Notice.svelte";
  import Row from "$lib/console/Row.svelte";
  import TextField from "$lib/console/TextField.svelte";
  import ComponentsStep from "$lib/components/ComponentsStep.svelte";
  import WindowControls from "$lib/components/WindowControls.svelte";
  import { COVER, NAME, SHORT, TINT } from "./about";
  import { ID } from "./nav";
  import { gameIcon } from "./state/gameicon.svelte";
  import { platform } from "./state/launch.svelte";
  import { firstRunChecks } from "./state/launchbar";
  import { library } from "$lib/state/library.svelte";
  import { sampleMode } from "$lib/state/preview";
  import { sampleCheck } from "./state/preview";
  import { session } from "./state/session.svelte";

  // Need for Speed's setup, full window: get the server, find the game,
  // check its files, then the game is added and its tile
  // takes the icon of the game's own executable. The launcher ships no
  // server: the first step is the launcher's own (ComponentsStep), which
  // downloads and installs the game's components, and passes by itself when
  // they are installed (or a development build names the server). Cancel
  // goes back home and adds nothing.
  let { onDone, onCancel }: { onDone: () => void; onCancel: () => void } = $props();

  const TITLES = ["Get the server", "Find your game", "Check the files", "Ready to play"];
  const [SERVER, FIND, CHECK, READY] = [0, 1, 2, 3];
  const STEPS = TITLES.length;
  let step = $state(SERVER);
  let gameDir = $state(session.settings.game_dir ?? "");
  let detected = $state<string[]>([]);
  let preflight = $state<Preflight | null>(null);
  let checkError = $state<string | null>(null);
  let checking = $state(false);
  let saving = $state(false);
  let saveError = $state<string | null>(null);
  let typing = $state(false);

  // A launcher copied into the game folder uses that folder: the find step
  // is skipped and the file check runs at once. The folder is only read.
  let inFolder = $derived(session.info?.game_in_launcher_folder ?? null);
  let skippedGame = $state(false);
  $effect(() => {
    const folder = inFolder;
    if (!folder || skippedGame || step !== FIND) return;
    skippedGame = true;
    untrack(() => {
      gameDir = folder;
      step = CHECK;
      void runCheck();
    });
  });

  // The components: the launcher installs them (GUI-CMP-012); the step
  // passes by itself once they are, or once a server can run anyway.
  let componentsDone = $state(false);
  $effect(() => {
    if (step !== SERVER || !session.loaded) return;
    if (componentsDone || session.serverReady) {
      untrack(() => {
        if (inTauri) void session.refreshInfo();
        step = FIND;
      });
    }
  });

  $effect(() => {
    // The browser preview has no disk to look at; `?sample` finds the usual place.
    (sampleMode ? Promise.resolve(["F:\\EA Games\\Need for Speed"]) : api.detectGameDirs())
      .then((dirs) => {
        detected = dirs;
        if (!gameDir && dirs[0]) gameDir = dirs[0];
      })
      .catch(() => {});
  });

  // The found install shows as one line with Change; typing a path is for
  // when nothing was found or the player asks to.
  let found = $derived(!typing && gameDir.trim().length > 0 && detected.includes(gameDir));

  async function browseGame() {
    const chosen = await pickFolder(`Choose the ${NAME} folder`);
    if (chosen) gameDir = chosen;
    else typing = true;
  }

  async function runCheck() {
    checking = true;
    checkError = null;
    preflight = null;
    try {
      await session.save({ game_dir: gameDir || null });
      const result = sampleMode ? await sampleCheck() : await api.runCheck();
      if (result.kind === "error") checkError = result.message;
      else {
        preflight = preflightFromResult(result);
      }
    } catch (e) {
      checkError = String(e instanceof Error ? e.message : e);
    } finally {
      checking = false;
    }
  }

  async function next() {
    if (step === FIND) {
      await session.save({ game_dir: gameDir || null });
      step = CHECK;
      await runCheck();
      return;
    }
    step = Math.min(STEPS - 1, step + 1);
  }

  async function finish() {
    if (!preflight) return;
    saving = true;
    saveError = null;
    try {
      await session.save({ first_run_done: true });
      library.markAdded(ID);
      await gameIcon.load();
      step = READY;
    } catch (e) {
      saveError = String(e instanceof Error ? e.message : e);
    } finally {
      saving = false;
    }
  }

  let canGoBack = $derived(step > FIND && step < READY && !(step === CHECK && inFolder !== null));

  let canNext = $derived(
    step === SERVER
      ? componentsDone || session.serverReady
      : step === FIND
        ? gameDir.trim().length > 0 && session.serverReady
        : preflight !== null,
  );

  let icon = $derived(gameIcon.url);

  // Next is disabled while the game folder is still being found, so the
  // highlight first lands on Cancel; once Next can be pressed it moves
  // there, unless it was moved on purpose since.
  let cancel: HTMLButtonElement | undefined = $state();
  $effect(() => {
    void step;
    if (!canNext || checking) return;
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active === cancel || active === document.body || active === null) {
        highlight(document.querySelector<HTMLElement>(".setup [data-nav-default]:not(:disabled)"));
      }
    });
  });

  function back() {
    if (step === STEPS - 1) onDone();
    else if (canGoBack) step = Math.max(0, step - 1);
    else onCancel();
  }

  const LEADS = [
    "Your own server runs the game's online world on this PC. It is downloaded once, checked against its publisher's signature, and kept in the launcher's folder.",
    "",
    "Making sure the game is the supported build. Nothing is changed by this check.",
    "Its tile is on your home now. Play starts your server and the game.",
  ];
</script>

<div class="setup" style="--tint: {TINT}" use:navScope={{ onBack: back }}>
  <!-- How far along: one thin bar across the top of the screen. -->
  <div
    class="progress"
    role="progressbar"
    aria-label="Setup progress"
    aria-valuemin={1}
    aria-valuemax={STEPS}
    aria-valuenow={step + 1}
  >
    <span style="width: {((step + 1) / STEPS) * 100}%"></span>
  </div>

  <header data-tauri-drag-region>
    {#if step < STEPS - 1}
      <button
        type="button"
        bind:this={cancel}
        class="round ps-hl"
        data-nav
        aria-label="Cancel setup"
        onclick={onCancel}><IconX size={16} stroke={1.8} aria-hidden="true" /></button
      >
    {/if}
    <span class="what">Set up {NAME}</span>
    <span class="count">Step {step + 1} of {STEPS}</span>
    <WindowControls />
  </header>

  <!-- As the game's page on Add a game: its cover on the left, the step
       beside it, its buttons under it; the moving background and the
       cover's soft light behind (App). -->
  <div class="page">
    <div class="art">
      <img src={COVER} alt="{NAME} cover" />
    </div>
    {#key step}
      <section class="info ps-enter ps-compact" aria-labelledby="step-title">
        <h1 id="step-title">{TITLES[step]}</h1>
        <p class="lead">
          {#if step === FIND}
            {found ? `We found your ${NAME} install.` : `Point Afterhours at your ${NAME} install.`}
          {:else}
            {LEADS[step]}
          {/if}
        </p>
        <div class="body">
          {#if step === SERVER}
            <ComponentsStep game={ID} bind:done={componentsDone} />
          {:else if step === FIND}
            {#if found}
              <InfoRow label="Found in the Usual Place" value={gameDir} mono stack />
              <Row
                label="Change Folder"
                description="The folder with NFS16.exe. Nothing in it is changed."
                chevron
                onclick={browseGame}
              />
            {:else}
              <Row
                label="Browse for the Game Folder"
                description="The folder with NFS16.exe. A launcher copied into the game folder uses that install by itself. Nothing in it is changed."
                chevron
                onclick={browseGame}
              />
              <TextField
                label="Game Folder"
                bind:value={gameDir}
                placeholder="F:\EA Games\Need for Speed"
              />
            {/if}
          {:else if step === CHECK}
            {#if inFolder}
              <InfoRow label="Using the Game in This Folder" value={inFolder} mono stack />
            {/if}
            {#if checking}
              <Notice>Checking the game files…</Notice>
              <div class="bar"><div class="fill indeterminate"></div></div>
            {:else if checkError}
              <Notice kind="warn">{checkError}</Notice>
              <Row label="Check Again" onclick={runCheck} />
            {:else if preflight}
              {#each firstRunChecks(preflight, platform) as row (row.label)}
                <InfoRow label={row.label}>
                  <span class="check" class:bad={!row.ok}
                    >{row.value}
                    {#if row.ok}
                      <IconCheck size={18} stroke={2} aria-label="Passed" />
                    {:else}
                      <IconX size={18} stroke={2} aria-label="Failed" />
                    {/if}</span
                  >
                </InfoRow>
              {/each}
            {/if}
            {#if saveError}<Notice kind="warn">{saveError}</Notice>{/if}
          {:else}
            <div class="ready">
              <span class="icon" class:has-icon={icon !== null}>
                {#if icon}<img src={icon} alt="" />{:else}<span class="short">{SHORT}</span>{/if}
              </span>
              <span class="ready-text">
                <span class="ready-name">{NAME}</span>
                <span class="added">Added to your games</span>
              </span>
            </div>
          {/if}
        </div>
        <div class="buttons">
          {#if step < CHECK}
            <Button label="Next" wide primary disabled={!canNext || checking} onclick={next} />
          {:else if step === CHECK}
            <Button
              label="Add the Game"
              wide
              primary
              disabled={saving || checking || !canNext}
              onclick={finish}
            />
          {:else}
            <Button label="Go to Games" wide primary onclick={onDone} />
          {/if}
          {#if canGoBack}
            <Button label="Back" onclick={() => (step = Math.max(0, step - 1))} />
          {/if}
        </div>
      </section>
    {/key}
  </div>
  <p class="legal">
    Community preservation project. Not affiliated with Electronic Arts or Ghost Games.
  </p>
</div>

<style>
  .setup {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    color: var(--ps-text);
  }
  .progress {
    position: absolute;
    z-index: 2;
    left: 0;
    right: 0;
    top: 0;
    height: 3px;
    background: rgba(255, 255, 255, 0.1);
  }
  .progress span {
    display: block;
    height: 100%;
    background: #f2f2f3;
    transition: width 420ms var(--ps-ease);
  }
  header {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 18px 12px 0 69px;
  }
  .what {
    font-size: 15px;
    font-weight: 500;
  }
  .count {
    margin-left: auto;
    font-size: 13px;
    color: var(--ps-soft);
  }
  .round {
    flex: 0 0 auto;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--ps-text);
    background: rgba(255, 255, 255, 0.08);
  }
  .page {
    flex: 1 1 auto;
    min-height: 0;
    display: grid;
    grid-template-columns: 240px minmax(0, 600px);
    grid-template-rows: minmax(0, 1fr);
    gap: 44px;
    padding: 36px 69px 16px;
  }
  .art {
    width: 240px;
    height: 320px;
    border-radius: 12px;
    overflow: hidden;
    background: #0c0d10;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
  }
  .art img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .info {
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  h1 {
    margin: 4px 0 0;
    font-size: 34px;
    line-height: 1.1;
    font-weight: 600;
  }
  .lead {
    margin: 12px 0 0;
    font-size: 16px;
    line-height: 1.5;
  }
  .body {
    flex: 0 1 auto;
    min-height: 0;
    overflow: auto;
    margin: 14px -14px 0;
    padding: 4px 0;
  }
  .buttons {
    flex: 0 0 auto;
    display: flex;
    gap: 12px;
    margin-top: 22px;
  }
  .legal {
    margin: 0;
    padding: 0 69px 18px;
    font-size: 11px;
    color: var(--ps-dim);
  }
  .bar {
    height: 6px;
    border-radius: var(--radius-pill);
    background: var(--graphite-raised);
    overflow: hidden;
  }
  .fill {
    height: 100%;
    border-radius: var(--radius-pill);
    background: var(--ink);
  }
  .fill.indeterminate {
    width: 35%;
    animation: slide 1.2s var(--ease-out) infinite;
  }
  @keyframes slide {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(300%);
    }
  }
  .ready {
    display: flex;
    align-items: center;
    gap: 20px;
    padding: 10px 14px;
  }
  /* The new game's tile, ringed white as a selected tile on the home. */
  .icon {
    flex: 0 0 auto;
    width: 112px;
    height: 112px;
    border-radius: 12px;
    display: grid;
    place-items: center;
    outline: 2px solid rgba(255, 255, 255, 0.9);
    outline-offset: 4px;
    background: linear-gradient(150deg, rgba(var(--tint), 0.7), rgba(16, 16, 22, 0.95));
    box-shadow: 0 14px 40px rgba(0, 0, 0, 0.55);
    animation: arrive 420ms var(--ps-spring);
  }
  .icon.has-icon {
    background: #000;
  }
  .icon.has-icon {
    overflow: hidden;
  }
  .icon img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .short {
    font-weight: 800;
    font-size: 32px;
    letter-spacing: 0.04em;
  }
  @keyframes arrive {
    from {
      transform: scale(0.85);
      opacity: 0;
    }
  }
  .ready-text {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .added {
    font-size: 13px;
    color: var(--ps-soft);
  }
  .ready-name {
    font-size: 20px;
    font-weight: 600;
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--ps-soft);
    font-size: 15px;
  }
  .check :global(svg) {
    color: #7bd88f;
  }
  .check.bad,
  .check.bad :global(svg) {
    color: #ff8a7a;
  }
  @media (prefers-reduced-motion: reduce) {
    .fill.indeterminate,
    .icon {
      animation: none;
    }
  }
</style>
