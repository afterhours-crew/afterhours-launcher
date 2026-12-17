<script lang="ts">
  import type { Snippet } from "svelte";
  import IconAlertTriangle from "@tabler/icons-svelte/icons/alert-triangle";
  import IconCircleCheck from "@tabler/icons-svelte/icons/circle-check";
  import IconInfoCircle from "@tabler/icons-svelte/icons/info-circle";
  import { passive } from "./passive";
  import "./console.css";

  // A line of explanation inside a page, as the console's notes under a
  // setting: an icon and a sentence on a faint panel. Warnings in amber,
  // done in green, otherwise plain. The keys and a controller land on it
  // (it does nothing), so a page can be walked to its end.
  let { kind = "info", children }: { kind?: "info" | "warn" | "done"; children: Snippet } =
    $props();
</script>

<div class="notice {kind}" role={kind === "warn" ? "alert" : "note"} use:passive>
  {#if kind === "warn"}<IconAlertTriangle size={20} stroke={1.7} aria-hidden="true" />
  {:else if kind === "done"}<IconCircleCheck size={20} stroke={1.7} aria-hidden="true" />
  {:else}<IconInfoCircle size={20} stroke={1.7} aria-hidden="true" />{/if}
  <span class="text">{@render children()}</span>
</div>

<style>
  .notice {
    flex-shrink: 0;
    display: flex;
    align-items: flex-start;
    gap: 12px;
    margin: 10px var(--ps-inset);
    padding: 12px 16px;
    border-radius: var(--ps-radius);
    background: rgba(255, 255, 255, 0.05);
    color: var(--ps-soft);
    font-size: var(--ps-note-font);
    line-height: 1.45;
    animation: ps-rise 220ms var(--ps-ease);
  }
  .notice :global(svg) {
    flex: 0 0 auto;
    margin-top: 1px;
  }
  .warn {
    background: rgba(255, 194, 51, 0.1);
    color: var(--ps-warn);
  }
  .done {
    color: #9fe3bd;
  }
  .text {
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
