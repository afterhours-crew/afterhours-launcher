<script lang="ts">
  import { untrack } from "svelte";
  import IconPlus from "@tabler/icons-svelte/icons/plus";
  import AvatarPicker from "$lib/console/AvatarPicker.svelte";
  import Avatar from "$lib/console/Avatar.svelte";
  import Bar from "$lib/console/Bar.svelte";
  import Button from "$lib/console/Button.svelte";
  import Dialog from "$lib/console/Dialog.svelte";
  import Notice from "$lib/console/Notice.svelte";
  import PortraitRail from "$lib/console/PortraitRail.svelte";
  import TextField from "$lib/console/TextField.svelte";
  import { navScope } from "$lib/console/focus";
  import HintBar from "$lib/components/HintBar.svelte";
  import { profiles } from "$lib/state/profiles.svelte";
  import {
    pictures,
    putProfile,
    removeProfile,
    type Person,
    type Picture,
    type Profiles,
  } from "$lib/state/profiles";

  // Who is playing, as the console's user screen: the portraits in a row,
  // Create Profile first, and the buttons that work along the bottom
  // (Options edits the highlighted profile). Making or editing a profile is
  // a picture and a name, one screen each.
  let {
    onDone,
    onSave,
    editActive = false,
  }: {
    editActive?: boolean;
    onDone: () => void;
    onSave: (next: Profiles) => Promise<void>;
  } = $props();
  let step = $state<"choose" | "picture" | "name">("choose");
  let highlighted = $state(untrack(() => profiles.active?.id ?? profiles.data.people[0]?.id ?? 0));
  let editing = $state<number | null>(null);
  let name = $state("");
  let picture = $state<Picture>(pictures[0].id);
  let image = $state<string>();
  let highlightedPicture = $state<Picture>(pictures[0].id);
  let deleting = $state(false);
  let busy = $state(false);
  let problem = $state("");
  let people = $derived(profiles.data.people);
  let options = $derived([
    { id: 0, label: "Create Profile" },
    ...people.map((p) => ({
      id: p.id,
      label: p.name,
      note: p.id === profiles.data.active ? "Active" : undefined,
    })),
  ]);
  let target = $derived(people.find((p) => p.id === highlighted));
  $effect(() => {
    if (profiles.loaded && !profiles.active && people.length)
      untrack(() => (highlighted = people[0]!.id));
  });
  untrack(() => {
    if (editActive && profiles.active) edit(profiles.active);
  });
  function edit(person?: Person) {
    if (busy) return;
    problem = "";
    editing = person?.id ?? null;
    picture = person?.picture ?? pictures[0].id;
    image = person?.image;
    highlightedPicture = picture;
    name = person?.name ?? "";
    step = person ? "name" : "picture";
  }
  function back() {
    if (busy || profiles.needsRestart) return;
    problem = "";
    if (step === "picture") step = editing ? "name" : "choose";
    else if (step === "name" && editActive) onDone();
    else if (step === "name") step = editing ? "choose" : "picture";
    else if (profiles.active) onDone();
  }
  // Back to where the change was started: the profile page, or the row of
  // portraits with the one that was changed (or the active one) highlighted.
  async function save(next: Profiles) {
    if (busy) return;
    busy = true;
    problem = "";
    const changed = editing;
    try {
      await onSave(next);
      if (profiles.needsRestart) return;
      if (changed === null || editActive || !profiles.active) onDone();
      else {
        editing = null;
        highlighted = people.some((p) => p.id === changed) ? changed : profiles.active.id;
        step = "choose";
      }
    } catch (e) {
      problem = String(e instanceof Error ? e.message : e);
    } finally {
      busy = false;
    }
  }
  function choose(id: number) {
    if (busy) return;
    if (id === 0) edit();
    else if (id === profiles.data.active) onDone();
    else void save({ ...profiles.data, active: id, revision: profiles.data.revision + 1 });
  }

  // Options edits the highlighted profile, as the hint says.
  function options_() {
    if (step === "choose" && !deleting && !busy && target) edit(target);
  }
  $effect(() => {
    window.addEventListener("console-options", options_);
    return () => window.removeEventListener("console-options", options_);
  });
  let leaves = $derived(step !== "choose" || profiles.active !== undefined);
  let hints = $derived(
    !profiles.loaded || profiles.needsRestart
      ? []
      : [
          { key: "Enter", label: "Select" },
          ...(leaves ? [{ key: "Esc", label: "Back", action: back }] : []),
          ...(step === "choose" && target
            ? [{ key: "O", label: "Edit Profile", action: options_ }]
            : []),
        ],
  );
</script>

<main class="profiles">
  {#key profiles.loaded && step}
    <section class="content ps-enter" use:navScope={{ onBack: back }}>
      {#if profiles.needsRestart}
        <h1>Opening Your Profile</h1>
        {#if problem}
          <Notice kind="warn">{problem}</Notice>
          <Button
            label="Restart Launcher"
            onclick={() => profiles.restart().catch((e) => (problem = String(e)))}
          />
        {:else}
          <div class="wait"><Bar value={null} label="Opening your profile" /></div>
        {/if}
      {:else if !profiles.loaded}
        {#if profiles.error}
          <h1>Could Not Open Your Profiles</h1>
          <Notice kind="warn">{profiles.error}</Notice>
          <Button label="Try Again" onclick={() => profiles.load()} />
        {/if}
      {:else if step === "choose"}
        <h1>{people.length ? "Switch Profile" : "Welcome to Afterhours"}</h1>
        <p class="sub">{people.length ? "Who's playing?" : "Create a profile to get started."}</p>
        <div class="rail">
          <PortraitRail label="Profiles" items={options} bind:highlighted onchoose={choose}>
            {#snippet portrait(id)}
              {@const person = people.find((p) => p.id === id)}
              {#if person}<Avatar
                  src={person.image}
                  name={person.picture}
                  color={person.picture}
                  size={202}
                />{:else}<IconPlus size={64} stroke={2} />{/if}
            {/snippet}
          </PortraitRail>
        </div>
      {:else if step === "picture"}
        <h1>Choose a Picture</h1>
        <p class="sub">Pick one of these, or use an image from this PC.</p>
        <div class="rail">
          <PortraitRail
            label="Profile pictures"
            items={[...pictures]}
            bind:highlighted={highlightedPicture}
            onchoose={(id) => {
              picture = id;
              image = undefined;
              step = "name";
            }}
          >
            {#snippet portrait(id)}<Avatar name={id} color={id} size={202} />{/snippet}
          </PortraitRail>
        </div>
        <div class="actions">
          <AvatarPicker
            onpick={(src) => {
              image = src;
              step = "name";
            }}
          />
        </div>
      {:else}
        <h1>{editing ? "Edit Profile" : "Create Your Profile"}</h1>
        <button
          type="button"
          class="change-picture"
          aria-label="Change picture"
          data-nav
          onclick={() => {
            if (busy) return;
            highlightedPicture = picture;
            step = "picture";
          }}
        >
          <Avatar src={image} name={picture} color={picture} size={147} />
          <span class="change">Change Picture</span>
        </button>
        <div class="field">
          <TextField
            primary
            label="Name"
            placeholder="Enter your name"
            bind:value={name}
            maxLength={32}
          />
        </div>
        <div class="actions">
          <Button
            wide
            label={editing ? "Save Changes" : "Create Profile"}
            disabled={!name.trim()}
            onclick={() => save(putProfile(profiles.data, editing, name, picture, image))}
          />
          {#if editing}<Button
              wide
              label="Remove Profile"
              onclick={() => {
                if (!busy) deleting = true;
              }}
            />{/if}
        </div>
      {/if}
      {#if busy && !profiles.needsRestart}<div class="wait">
          <Bar value={null} label="Saving" />
        </div>{/if}
      {#if problem && !profiles.needsRestart}<Notice kind="warn">{problem}</Notice>{/if}
    </section>
  {/key}
</main>
<HintBar {hints} />
{#if deleting}
  <Dialog
    title="Remove {people.find((p) => p.id === editing)?.name}?"
    onCancel={() => (deleting = false)}
    buttons={[
      { label: "Cancel", action: () => (deleting = false) },
      {
        label: "Remove",
        action: () => {
          deleting = false;
          if (editing) void save(removeProfile(profiles.data, editing));
        },
      },
    ]}>This removes the profile from the chooser. Its saved game files stay on this PC.</Dialog
  >
{/if}

<style>
  /* The console's user screen, at 1280 x 720: the title's middle at 110 px,
     the line under it at 163, the portraits' middle at 365. The room a
     taller window has goes above it (--centre, App.svelte). */
  .profiles {
    flex: 1;
    min-height: 0;
    overflow-x: clip;
    overflow-y: auto;
    padding-top: calc(30px + var(--centre, 0px));
    text-align: center;
    color: var(--ps-text);
  }
  .content {
    width: 100%;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  h1 {
    margin: 0;
    font-size: 36px;
    font-weight: 400;
    line-height: 1.3;
  }
  .sub {
    margin: 18px 0 0;
    font-size: 18px;
    line-height: 1.3;
    color: var(--ps-soft);
  }
  .rail {
    width: 100%;
    margin-top: 78px;
  }
  .field {
    width: 520px;
    margin-top: 26px;
    text-align: left;
  }
  .actions {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    margin-top: 28px;
  }
  .wait {
    width: 260px;
    margin-top: 28px;
  }
  .change-picture {
    margin-top: 44px;
    display: grid;
    justify-items: center;
    gap: 10px;
    color: var(--ps-soft);
  }
  .change-picture :global(.avatar) {
    outline: 2px solid transparent;
    outline-offset: 2px;
  }
  .change-picture:focus :global(.avatar) {
    outline-color: var(--ps-text);
  }
  .change-picture:focus {
    color: var(--ps-text);
  }
  .change {
    font-size: 15px;
  }
</style>
