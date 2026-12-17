<script lang="ts">
  import IconCopy from "@tabler/icons-svelte/icons/copy";
  import IconPlayerPlay from "@tabler/icons-svelte/icons/player-play";
  import IconPlayerStop from "@tabler/icons-svelte/icons/player-stop";
  import { inTauri } from "$lib/api/tauri";
  import { api } from "../../api/tauri";
  import InfoRow from "$lib/console/InfoRow.svelte";
  import Notice from "$lib/console/Notice.svelte";
  import Row from "$lib/console/Row.svelte";
  import SwitchRow from "$lib/console/SwitchRow.svelte";
  import { formatDuration } from "$lib/state/format";
  import { hostModel } from "../../state/host";
  import { isLive } from "../../state/launchbar";
  import { sampleMode } from "$lib/state/preview";
  import { current, records } from "../../state/records.svelte";
  import { sharedPairingCode, shortPairingCode, thisPcFacts } from "../../state/serverpicker";
  import { servers } from "../../state/servers.svelte";
  import { session } from "../../state/session.svelte";
  import StatusDot from "./StatusDot.svelte";

  // This PC's own server (I1): what it is doing, Serve or Stop, sharing it
  // with your other PCs and the pairing code they paste, then its details.
  // Looked at while another server is in use, it has Use This PC instead,
  // which switches back and starts the server.
  let { now, inUse }: { now: number; inUse: boolean } = $props();

  let model = $derived(
    hostModel({
      serverReady: session.serverReady || !inTauri,
      gameChosen: session.settings.game_dir !== null || !inTauri,
      status: session.status,
      running: session.running,
    }),
  );
  // Sharing changes when the server next starts, so the switch rests while
  // a session is live or this window's own is still finishing.
  let running = $derived(isLive(session.status?.state) || session.running);
  let runningFor = $derived(
    running && session.startedAt ? formatDuration(now - session.startedAt.getTime()) : null,
  );
  let shared = $derived(session.settings.share_address !== null);
  let local = $derived(session.settings.local_api);
  let address = $derived(
    local ? `${session.settings.share_address ?? "127.0.0.1"}:${local.port}` : null,
  );
  let code = $derived(sharedPairingCode(session.settings.share_address, local));
  let version = $derived(
    session.info?.server.pinned_tag?.replace(/^v/, "") ?? session.info?.server.version_line ?? null,
  );
  let profiles = $derived(current(records.profiles));
  let saves = $derived(profiles && !profiles.truncated ? profiles.accounts.length : null);
  let facts = $derived(
    thisPcFacts({
      address,
      version,
      runningFor,
      saves,
      lastPlayed: servers.list.this_pc.last_played_utc,
      now: new Date(now),
    }),
  );
  let note = $state<{ kind: "ready" | "warn"; text: string } | null>(null);
  // The switch shows what was saved: a refused change flips it back.
  let shareKey = $state(0);

  // The chip of old: what the server is doing, and its shared address while
  // it runs.
  let stateWord = $derived(
    running && session.settings.share_address
      ? `${model.state} · ${session.settings.share_address}`
      : model.state,
  );
  // "Stop server" in the console's Title Case.
  let actionLabel = $derived(model.button.label.replace(/\b\w/g, (c) => c.toUpperCase()));

  const shareHelp =
    "Your server then listens on this PC's network address, so a launcher on another PC on your network can use it, and the game no longer runs on this PC. Windows may ask you to allow it through the firewall. Takes effect when the server next starts.";

  function act() {
    if (model.button.action === "stop") void session.stop();
    else if (model.button.action === "serve") void session.start("serve");
  }

  async function share(enabled: boolean) {
    note = null;
    try {
      if (sampleMode) {
        session.settings = { ...session.settings, share_address: enabled ? "192.168.1.32" : null };
        return;
      }
      session.settings = await api.setSharing(enabled);
      note = {
        kind: "ready",
        text: enabled
          ? "Shared from its next start. Serve it, then copy the pairing code for your other PCs."
          : "Kept on this PC from its next start.",
      };
    } catch (e) {
      note = { kind: "warn", text: String(e instanceof Error ? e.message : e) };
      shareKey++;
    }
  }

  async function copy() {
    if (!code) return;
    note = null;
    try {
      await navigator.clipboard.writeText(code);
      note = {
        kind: "ready",
        text: "Pairing code copied. Paste it on your other PC under Server › Add a Server.",
      };
    } catch {
      note = { kind: "warn", text: "Could not reach the clipboard." };
    }
  }
</script>

<div class="ps-section head">
  {#if inUse}<StatusDot dot={model.dot} />{/if}This PC · {inUse ? "In use" : "Not in use"}
</div>
{#if inUse}
  <Row label={actionLabel} value={stateWord} disabled={model.button.disabled} onclick={act}>
    {#snippet icon()}{#if model.button.action === "serve"}<IconPlayerPlay
          size={20}
          stroke={1.7}
        />{:else}<IconPlayerStop size={20} stroke={1.7} />{/if}{/snippet}
  </Row>
  {#if model.reason}<Notice>{model.reason}</Notice>{/if}
{:else}
  <Row
    label="Use This PC"
    description="Use This PC switches back and starts its server; Play, World, Profile and Map then follow it."
    value="Not in use"
    disabled={servers.busy !== null}
    onclick={() => void servers.use(null)}
  >
    {#snippet icon()}<IconPlayerPlay size={20} stroke={1.7} />{/snippet}
  </Row>
{/if}

<div class="ps-section">Your other PCs</div>
{#if running}
  <Row label="Let Your Other PCs Use This Server" value={shared ? "On" : "Off"} disabled />
  <Notice
    >Sharing takes effect when the server next starts, so it can be changed once this session has
    ended.</Notice
  >
{:else}
  {#key shareKey}
    <SwitchRow
      label="Let Your Other PCs Use This Server"
      description={shareHelp}
      checked={shared}
      onchange={(on) => void share(on)}
    />
  {/key}
{/if}
{#if code}
  <Row
    label="Copy Pairing Code"
    description="{code} · paste it on your other PC under Server › Add a Server."
    value={shortPairingCode(code)}
    onclick={copy}
  >
    {#snippet icon()}<IconCopy size={20} stroke={1.7} />{/snippet}
  </Row>
{:else if shared}
  <Notice>Serve once to get the pairing code.</Notice>
{/if}
{#if note}<Notice kind={note.kind === "ready" ? "done" : "warn"}>{note.text}</Notice>{/if}

<div class="ps-section">Details</div>
{#each facts as fact (fact.label)}
  <InfoRow label={fact.label} value={fact.value} mono={fact.label === "Address"} />
{/each}

<style>
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
</style>
