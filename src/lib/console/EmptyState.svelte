<script lang="ts">
  import Button from "./Button.svelte";
  import "./console.css";

  // A page with nothing on it yet, as the console's "Nothing shared yet":
  // a title and one grey line in the middle, and the button that fills it.
  let {
    title,
    text,
    action,
    onclick,
  }: { title: string; text: string; action: string; onclick: () => void } = $props();
</script>

<div class="empty">
  <h2>{title}</h2>
  <p>{text}</p>
  <Button label={action} {onclick} />
</div>

<style>
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding-top: 62px;
    text-align: center;
    color: var(--ps-text);
  }
  h2 {
    margin: 0;
    font-size: 24px;
    font-weight: 400;
  }
  p {
    margin: 12px 0 34px;
    font-size: 17px;
    color: var(--ps-soft);
  }
</style>
