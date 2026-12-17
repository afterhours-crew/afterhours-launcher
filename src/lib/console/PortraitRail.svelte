<script lang="ts" generics="T extends string | number">
  import type { Snippet } from "svelte";
  import "./console.css";

  // The console's user screen ("Who's using this controller?"): a row of
  // round portraits that slides so the highlighted one stands in the middle,
  // larger than the rest, with its name under it. Left and right walk the
  // row and stop at its ends; Cross chooses. Sizes are measured from a 1080p
  // frame of that screen (design/console-kit.md, "Portraits").
  let {
    label,
    items,
    highlighted = $bindable(),
    portrait,
    onchoose,
  }: {
    label: string;
    /** `note` is the small line under a name, as the console's "Logged In". */
    items: { id: T; label: string; note?: string | undefined }[];
    highlighted: T;
    /** Drawn 202 px wide; the row scales those that are not highlighted. */
    portrait: Snippet<[T]>;
    onchoose: (id: T) => void;
  } = $props();
  let index = $derived(
    Math.max(
      0,
      items.findIndex((item) => item.id === highlighted),
    ),
  );
</script>

<div class="viewport" role="group" aria-label={label} data-nav-group data-nav-row>
  <div class="rail" style:--index={index}>
    {#each items as item (item.id)}
      <button
        type="button"
        class:current={item.id === highlighted}
        data-nav
        data-nav-default={item.id === highlighted || undefined}
        aria-label={item.note ? `${item.label}, ${item.note}` : item.label}
        onfocus={() => (highlighted = item.id)}
        onclick={() => onchoose(item.id)}
      >
        <span class="portrait">{@render portrait(item.id)}</span>
        <span class="label">{item.label}</span>
        {#if item.note}<span class="note">{item.note}</span>{/if}
      </button>
    {/each}
  </div>
</div>

<style>
  .viewport {
    width: 100%;
    overflow: clip;
    padding: 12px 0;
  }
  /* 219 px from portrait to portrait, 245 px on either side of the
     highlighted one. */
  .rail {
    --step: 219px;
    --wide: 271px;
    display: flex;
    width: max-content;
    margin-left: 50%;
    transform: translateX(calc(var(--index) * var(--step) * -1 - var(--wide) / 2));
    transition: transform var(--motion-base) var(--ease-out);
  }
  button {
    flex: 0 0 auto;
    width: var(--step);
    display: grid;
    /* As wide as the button, so a long name never moves the portrait. */
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    align-content: start;
    color: var(--ps-soft);
    transition: width var(--motion-base) var(--ease-out);
  }
  button.current {
    width: var(--wide);
    color: var(--ps-text);
  }
  .portrait {
    display: grid;
    place-items: center;
    width: 202px;
    height: 202px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.08);
    transform: scale(0.73);
    transition: transform var(--motion-base) var(--ease-out);
  }
  .current .portrait {
    transform: none;
  }
  button:focus .portrait {
    outline: 2px solid var(--ps-text);
    outline-offset: 2px;
  }
  .label {
    max-width: 95%;
    margin-top: 10px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: 19px;
    line-height: 1.3;
  }
  /* The highlighted name is read in full. */
  .current .label {
    width: max-content;
    max-width: none;
    overflow: visible;
  }
  .note {
    margin-top: 4px;
    font-size: 14px;
    color: var(--ps-soft);
  }
  @media (prefers-reduced-motion: reduce) {
    .rail,
    button,
    .portrait {
      transition: none;
    }
  }
</style>
