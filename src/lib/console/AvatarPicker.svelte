<script lang="ts">
  import Button from "./Button.svelte";
  import Notice from "./Notice.svelte";

  let { onpick }: { onpick: (image: string) => void } = $props();
  let input: HTMLInputElement;
  let busy = $state(false);
  let error = $state("");

  async function importImage() {
    const file = input.files?.[0];
    if (!file) return;
    input.value = "";
    busy = true;
    error = "";
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 256;
        const context = canvas.getContext("2d");
        if (!context) throw new Error();
        const side = Math.min(bitmap.width, bitmap.height);
        context.drawImage(
          bitmap,
          (bitmap.width - side) / 2,
          (bitmap.height - side) / 2,
          side,
          side,
          0,
          0,
          256,
          256,
        );
        if (input?.isConnected) onpick(canvas.toDataURL("image/png"));
      } finally {
        bitmap.close();
      }
    } catch {
      error = "Could not read that picture. Choose a PNG, JPEG or WebP image.";
    } finally {
      busy = false;
    }
  }
</script>

<input
  hidden
  type="file"
  accept="image/png,image/jpeg,image/webp"
  bind:this={input}
  onchange={importImage}
/>
<Button label="Choose an Image" onclick={() => !busy && input.click()} />
{#if error}<Notice kind="warn">{error}</Notice>{/if}
