<script lang="ts">
  import type { GameSaveData } from "$lib/games/module";
  import Dialog from "./Dialog.svelte";
  import Notice from "./Notice.svelte";
  import Row from "./Row.svelte";

  let { save, gameName }: { save?: GameSaveData | null; gameName: string } = $props();
  let confirm = $state<{
    target: GameSaveData;
    operation: "reset" | "restore";
    source?: string;
  } | null>(null);
  let busy = $state(false);
  let note = $state<{ kind: "done" | "warn"; text: string } | null>(null);

  async function run(
    target: GameSaveData,
    operation: "open" | "copy" | "reset" | "restore" | "chooseRestore",
    source?: string,
  ) {
    confirm = null;
    if (busy || target.id !== save?.id || (operation !== "open" && save.readOnly)) return;
    busy = true;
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
      busy = false;
    }
  }
</script>

{#if save}
  {@const target = save}
  <Row label="Open save folder" disabled={busy} chevron onclick={() => void run(target, "open")} />
  <Row
    label="Save a copy"
    disabled={busy || !!save.readOnly}
    chevron
    onclick={() => void run(target, "copy")}
  />
  <Row
    label="Restore a copy"
    chevron
    disabled={busy || !!save.readOnly}
    onclick={() => void run(target, "chooseRestore")}
  />
  <Row
    label="Reset progress"
    disabled={busy || !!save.readOnly}
    onclick={() => (confirm = { target, operation: "reset" })}
  />
  {#if save.readOnly}<Notice>{save.readOnly}</Notice>{/if}
{/if}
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
