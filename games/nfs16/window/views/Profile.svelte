<script lang="ts">
  import { untrack } from "svelte";
  import Notice from "$lib/console/Notice.svelte";
  import Row from "$lib/console/Row.svelte";
  import Tabs from "$lib/console/Tabs.svelte";
  import { featureReady } from "../state/capabilities";
  import { current, records } from "../state/records.svelte";
  import { go, openPage } from "../nav";
  import type { ProfileSection } from "../nav";
  import { session } from "../state/session.svelte";
  import Cars from "./profile/Cars.svelte";
  import EditDriver from "./profile/EditDriver.svelte";
  import Overview from "./profile/Overview.svelte";
  import SaveData from "./profile/SaveData.svelte";
  import Story from "./profile/Story.svelte";

  // The game's Driver section: the profile from the save (G1b), Cars (H2),
  // Story, Save data (H3) and Edit driver (H4) as tabs, each with its own
  // address (#/profile/<section>). All but Story and Edit driver read the
  // server's `profile --json`, so without the `profile` capability Cars and
  // Save data rest and Overview gives one note. Edit driver's launcher-only
  // picture works regardless.
  let section = $derived((openPage() ?? "overview") as ProfileSection);
  let ready = $derived(featureReady(session.info?.server, "profile"));
  let load = $derived(records.profile);
  let profile = $derived(current(load));

  let tabs = $derived<{ id: ProfileSection; label: string; disabled?: boolean }[]>([
    { id: "overview", label: "Overview" },
    { id: "cars", label: "Cars", disabled: !ready },
    { id: "story", label: "Story" },
    { id: "save-data", label: "Save Data", disabled: !ready },
    { id: "edit-driver", label: "Launcher profile" },
  ]);

  $effect(() => {
    if (ready) untrack(() => void records.loadProfile());
  });

  // Each tab opens at its top.
  let pane: HTMLDivElement | undefined = $state();
  $effect(() => {
    void section;
    if (pane) pane.scrollTop = 0;
  });
</script>

<div class="driver">
  <Tabs items={tabs} value={section} label="Driver" onselect={(id) => go("profile", id)} />

  <div class="pane" bind:this={pane}>
    {#key section}
      <div class="ps-enter">
        {#if section === "edit-driver"}
          <EditDriver />
        {:else if section === "story"}
          <Story />
        {:else if !ready}
          <Notice
            >Coming in a future update: your driver, cars and save data, read from your save.</Notice
          >
          <Row
            label="Launcher profile"
            description="Open the profile for this driver."
            chevron
            onclick={() => go("profile", "edit-driver")}
          />
        {:else if section === "save-data"}
          <SaveData />
        {:else if !profile}
          {#if load.kind === "error"}
            <Notice kind="warn">Could not read your save: {load.message}</Notice>
            <Row label="Try Again" onclick={() => records.loadProfile()} />
          {:else}
            <Notice>Reading your save…</Notice>
          {/if}
        {:else}
          {#if load.kind === "error"}
            <Notice kind="warn">Showing the last read. {load.message}</Notice>
          {/if}
          {#if profile.warnings.length > 0}
            <Notice>{profile.warnings.join(" ")}</Notice>
          {/if}
          {#if section === "cars"}
            <Cars {profile} />
          {:else}
            <Overview {profile} />
          {/if}
        {/if}
      </div>
    {/key}
  </div>
</div>

<style>
  .driver {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    color: var(--ps-text);
  }
  .pane {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    padding-bottom: 32px;
  }
</style>
