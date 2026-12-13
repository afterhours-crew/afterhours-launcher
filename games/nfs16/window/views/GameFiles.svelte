<script lang="ts">
  import { pickFolder } from "$lib/api/tauri";
  import { api } from "../api/tauri";
  import Notice from "$lib/console/Notice.svelte";
  import Row from "$lib/console/Row.svelte";
  import Select from "$lib/console/Select.svelte";
  import { sampleMode } from "$lib/state/preview";
  import { go } from "../nav";
  import { servers } from "../state/servers.svelte";
  import { session } from "../state/session.svelte";

  let gameDir = $derived(session.settings.game_dir);
  let dataDir = $derived(session.settings.data_dir ?? session.info?.data_dir ?? null);
  let note = $state<{ kind: "ready" | "warn"; text: string } | null>(null);
  let checking = $state(false);

  function failure(e: unknown): string {
    return String(e instanceof Error ? e.message : e);
  }

  async function check() {
    checking = true;
    note = null;
    try {
      const result = await api.runCheck();
      note =
        result.kind === "ok"
          ? { kind: "ready", text: "Supported build. Nothing was changed." }
          : { kind: "warn", text: result.message };
    } catch (e) {
      note = { kind: "warn", text: failure(e) };
    } finally {
      checking = false;
    }
  }

  async function changeGame() {
    const chosen = await pickFolder("Choose the Need for Speed (2015) folder");
    if (!chosen) return;
    await session.save({ game_dir: chosen });
    await session.refreshInfo();
    await check();
  }

  // Your servers, this PC's own and the ones on other PCs, are picked on
  // Server; what closing does with a shared server is remembered there
  // and changed here.
  let closeAction = $derived(servers.list.close_action);
  const closeOptions = [
    { value: "ask" as const, label: "Ask Me" },
    { value: "keep" as const, label: "Keep It Running" },
    { value: "stop" as const, label: "Stop It" },
  ];

  async function openData() {
    note = null;
    try {
      if (sampleMode) throw new Error("The browser preview cannot open folders.");
      await api.openFolder("data");
    } catch (e) {
      note = { kind: "warn", text: failure(e) };
    }
  }
</script>

<div class="ps-section">Game</div>
<Row
  label="Game Folder"
  description={gameDir ?? "Not chosen yet"}
  value={checking ? "Checking…" : "Change"}
  chevron
  disabled={checking}
  onclick={changeGame}
/>
<Row
  label="Check Game Files"
  description="Makes sure the game is the supported build. Nothing is changed."
  disabled={checking}
  onclick={check}
/>

<div class="ps-section">Saves and logs</div>
<Row
  label="Open Data Folder"
  description={dataDir ?? "Saves and logs for this profile"}
  chevron
  onclick={openData}
/>

<div class="ps-section">Servers</div>
<Row
  label="Your Servers"
  description="This PC's own server and the ones on your other PCs, picked on Server."
  chevron
  onclick={() => go("server")}
/>
<Select
  label="When I Close While My Shared Server Runs"
  description="Your other PCs may be on your shared server. Keep it running and the launcher closes without it. A server that is not shared stops when the launcher closes."
  options={closeOptions}
  value={closeAction}
  onchange={(value) => void servers.setCloseAction(value)}
/>

{#if note}<Notice kind={note.kind === "ready" ? "done" : "warn"}>{note.text}</Notice>{/if}
