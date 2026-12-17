<script lang="ts">
  import type { GameSaveData } from "$lib/games/module";
  import Bar from "./Bar.svelte";
  import Dialog from "./Dialog.svelte";
  import Notice from "./Notice.svelte";
  import Row from "./Row.svelte";

  let { save, gameName }: { save?: GameSaveData | null; gameName: string } = $props();
  let confirm = $state<{
    target: GameSaveData;
    operation: "reset" | "restore";
    source?: string;
  } | null>(null);
  // The rows stay choosable while one works, so the highlight keeps its
  // place; a press then does nothing (run). What is under way shows under them.
  let working = $state<string | null>(null);
  // A replaced save is read again before the new one shows: its rows stay.
  let held = $state<GameSaveData | null>(null);
  let shown = $derived(save ?? held);
  const DOING = {
    open: "Opening the save folder",
    copy: "Saving a copy",
    chooseRestore: "Choosing a copy",
    restore: "Restoring your progress",
    reset: "Resetting your progress",
  } as const;
  let note = $state<{ kind: "done" | "warn"; text: string } | null>(null);

  async function run(
    target: GameSaveData,
    operation: "open" | "copy" | "reset" | "restore" | "chooseRestore",
    source?: string,
  ) {
    confirm = null;
    if (working || target.id !== save?.id || (operation !== "open" && save.readOnly)) return;
    working = DOING[operation];
    held = target;
    note = null;
    try {
      if (operation === "chooseRestore") {
        const path = await target.chooseCopy();
        if (path && target.id === save?.id)
          confirm = { target, operation: "restore", source: path };
      }
      if (operation === "open") await target.openFolder();
      if (operation === "copy") {
        const path = await target.saveCopy();
        if (path) note = { kind: "done", text: `Saved a copy of ${target.name} in ${path}` };
      }
      if (operation === "reset" || (operation === "restore" && source)) {
        const path = await (operation === "reset"
          ? target.resetProgress()
          : target.restoreCopy(source!));
        if (path)
          note = {
            kind: "done",
            text: `${operation === "reset" ? "Reset" : "Restored"} ${target.name}’s progress. Recovery copy in ${path}`,
          };
      }
    } catch (e) {
      note = { kind: "warn", text: String(e instanceof Error ? e.message : e) };
    } finally {
      working = null;
      held = null;
    }
  }
</script>

{#if shown}
  {@const target = shown}
  <Row label="Open Save Folder" chevron onclick={() => void run(target, "open")} />
  <Row
    label="Save a Copy"
    description="Keeps this career in a folder you choose."
    disabled={!!target.readOnly}
    chevron
    onclick={() => void run(target, "copy")}
  />
  <Row
    label="Restore a Copy"
    description="Goes back to a copy you saved. Your progress now is kept as a recovery copy."
    chevron
    disabled={!!target.readOnly}
    onclick={() => void run(target, "chooseRestore")}
  />
  <Row
    label="Reset Progress"
    description="Starts the game from the beginning. Your progress now is kept as a recovery copy."
    disabled={!!target.readOnly}
    onclick={() => {
      if (!working) confirm = { target, operation: "reset" };
    }}
  />
  {#if target.readOnly}<Notice>{target.readOnly}</Notice>{/if}
{/if}
{#if working}<div class="working" role="status">
    <span>{working}…</span>
    <Bar value={null} label={working} />
  </div>{/if}
{#if note}<Notice kind={note.kind}>{note.text}</Notice>{/if}
{#if confirm && confirm.target.id === save?.id}
  {@const target = confirm.target}
  {@const operation = confirm.operation}
  {@const source = confirm.source}
  {@const verb = operation === "reset" ? "Reset" : "Restore"}
  <Dialog
    title={verb + " " + target.name + "’s progress in " + gameName + "?"}
    buttons={[
      { label: "Cancel", action: () => (confirm = null) },
      { label: verb, action: () => void run(target, operation, source) },
    ]}
    onCancel={() => (confirm = null)}
  >
    {operation === "reset"
      ? "Start this game again from the beginning."
      : "Restore progress from " + source + "."}
    A recovery copy will be saved first.
  </Dialog>
{/if}

<style>
  .working {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: var(--ps-info-pad);
    font-size: var(--ps-note-font);
    color: var(--ps-soft);
  }
</style>
