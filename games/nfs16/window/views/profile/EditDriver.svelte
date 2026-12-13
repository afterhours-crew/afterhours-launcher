<script lang="ts">
  import { router } from "$lib/state/router.svelte";
  import { driverIdentity } from "../../state/driver-picture";
  import Avatar from "$lib/console/Avatar.svelte";
  import Row from "$lib/console/Row.svelte";
  import Notice from "$lib/console/Notice.svelte";
  let player = $derived(driverIdentity());
</script>

{#if player}
  <Row
    label={player.name}
    description="Edit your name and picture in your launcher profile."
    chevron
    onclick={() => router.go("player")}
  >
    {#snippet icon()}<Avatar
        src={player.image}
        color={player.picture}
        name={player.name}
      />{/snippet}
  </Row>
{:else}
  <Notice>This server manages its own driver.</Notice>
{/if}
