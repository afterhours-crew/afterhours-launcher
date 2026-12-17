<script lang="ts">
  import type { Snippet } from "svelte";
  import "./console.css";

  // A round icon at the right of a page's tabs, as the console's profile
  // page has for Edit Profile: the icon alone, and while it is highlighted a
  // light disc behind it and its name under it. Cross or a click presses it.
  let {
    label,
    icon,
    onclick,
  }: {
    label: string;
    /** 24 px. */
    icon: Snippet;
    onclick: () => void;
  } = $props();
</script>

<button type="button" data-nav aria-label={label} {onclick}>
  <span class="disc">{@render icon()}</span>
  <span class="name" aria-hidden="true">{label}</span>
</button>

<style>
  button {
    position: relative;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    color: var(--ps-text);
  }
  .disc {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    border-radius: 50%;
    transition: none;
  }
  button:focus .disc {
    background: var(--ps-text);
    color: #111;
    transition:
      background-color var(--ps-arrive) var(--ps-ease) var(--ps-arrive-delay),
      color var(--ps-arrive) var(--ps-ease) var(--ps-arrive-delay);
  }
  .name {
    position: absolute;
    top: calc(100% + 4px);
    left: 50%;
    translate: -50% 0;
    font-size: 14px;
    white-space: nowrap;
    opacity: 0;
    pointer-events: none;
  }
  button:focus .name {
    opacity: 1;
    transition: opacity var(--ps-arrive) var(--ps-ease) var(--ps-arrive-delay);
  }
  @media (prefers-reduced-motion: reduce) {
    button:focus .disc,
    button:focus .name {
      transition: none;
    }
  }
</style>
