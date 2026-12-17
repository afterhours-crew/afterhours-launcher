<script lang="ts">
  import type { Snippet } from "svelte";
  import { passive } from "./passive";
  import "./console.css";

  // A read-only line of a settings page, as the console's "Console
  // Information": a label and its value. Long values (paths, hashes) go
  // under the label. The keys and a controller land on it as on any row,
  // so they walk a whole page and it scrolls along; it does nothing
  // (passive.ts).
  let {
    label,
    value = null,
    mono = false,
    stack = false,
    children,
  }: {
    label: string;
    value?: string | null;
    /** Data (paths, versions, hashes) in the monospace face. */
    mono?: boolean;
    /** The value under the label, for long values. */
    stack?: boolean;
    /** Instead of `value`: anything to show on the right. */
    children?: Snippet;
  } = $props();
</script>

<div class="info" class:stack use:passive>
  <span class="label">{label}</span>
  {#if children}<span class="value">{@render children()}</span>
  {:else}<span class="value" class:mono>{value ?? "—"}</span>{/if}
</div>

<style>
  .info {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 24px;
    flex-shrink: 0;
    min-height: var(--ps-info-height);
    padding: var(--ps-info-pad);
    box-sizing: border-box;
    border-radius: var(--ps-radius);
    margin: 0 0;
  }
  /* A read-only row keeps its divider across pointer and keyboard focus. */
  .info::after {
    content: "";
    position: absolute;
    left: var(--ps-inset);
    right: var(--ps-inset);
    bottom: -1px;
    height: 1px;
    background: var(--ps-line);
  }
  .label {
    flex: 0 0 auto;
    font-size: var(--ps-info-font);
    color: var(--ps-text);
  }
  .value {
    min-width: 0;
    font-size: var(--ps-value-font);
    color: var(--ps-soft);
    text-align: right;
    overflow-wrap: anywhere;
  }
  .mono {
    font-family: var(--font-mono);
    font-size: 13px;
  }
  .stack {
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
  }
  .stack .value {
    text-align: left;
  }
</style>
