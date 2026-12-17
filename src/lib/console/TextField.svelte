<script lang="ts">
  import Keyboard from "./Keyboard.svelte";
  import { input } from "./input.svelte";
  import "./console.css";

  // A text setting, as the console's "Password" row: the row shows the text
  // (dots for a password) and Cross opens it in a pop-out panel to edit.
  // With a controller the panel has the on-screen keys; with a keyboard and
  // mouse it has only its text field, to type in.
  let {
    label,
    value = $bindable(""),
    placeholder = "Not set",
    password = false,
    primary = false,
    maxLength = Infinity,
  }: {
    label: string;
    value?: string;
    placeholder?: string;
    password?: boolean;
    primary?: boolean;
    maxLength?: number;
  } = $props();

  let open = $state(false);
  // The panel keeps the layout it opened with (keys for a controller, a
  // plain field for a keyboard), even if the other is picked up mid-typing.
  let withKeys = $state(false);
  let shown = $derived(
    value ? (password ? "•".repeat(Math.min(value.length, 12)) : value) : placeholder,
  );
</script>

<button
  type="button"
  class="ps-row ps-hl"
  data-nav
  data-nav-default={primary || undefined}
  aria-haspopup="dialog"
  onclick={() => {
    withKeys = input.mode === "pad";
    open = true;
  }}
>
  <span class="ps-label">{label}</span>
  <span class="ps-value" class:empty={!value}>{shown}</span>
</button>

{#if open}
  <Keyboard
    title={label}
    {value}
    {password}
    {maxLength}
    keys={withKeys}
    onDone={(text) => {
      value = text;
      open = false;
    }}
    onCancel={() => (open = false)}
  />
{/if}

<style>
  .ps-value {
    max-width: 75%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .empty {
    color: var(--ps-dim);
  }
</style>
