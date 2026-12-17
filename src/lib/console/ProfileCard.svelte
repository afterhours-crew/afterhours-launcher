<script lang="ts">
  import type { Snippet } from "svelte";
  import "./console.css";

  // A card of the console's profile Overview (Trophies, Most Played, Games,
  // Friends): a flat dark card, 246 x 300, with its picture or numbers at the
  // top and its name over its count at the bottom. Cross opens it.
  let {
    label,
    value,
    children,
    onclick,
  }: { label: string; value: string; children: Snippet; onclick: () => void } = $props();
</script>

<button type="button" class="card ps-hl" data-nav aria-label="{label}, {value}" {onclick}>
  <span class="top">{@render children()}</span>
  <span class="label">{label}</span>
  <span class="value">{value}</span>
</button>

<style>
  .card {
    flex: 0 0 246px;
    height: 300px;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: 22px 20px;
    border-radius: var(--ps-radius);
    background-color: rgba(20, 21, 26, 0.72);
    color: var(--ps-text);
    text-align: left;
  }
  .card:focus {
    background-color: rgba(38, 40, 47, 0.86);
  }
  .top {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .label {
    font-size: 16px;
    color: var(--ps-soft);
  }
  .value {
    margin-top: 2px;
    font-size: 18px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
