<script lang="ts" module>
  // Whether a session's details are open. Kept for the app's lifetime so
  // coming back from the log viewer lands on the same session.
  const page = $state({ detail: false });
</script>

<script lang="ts">
  import type { Glyph as Icon } from "$lib/components/glyph";
  import IconAlertTriangle from "@tabler/icons-svelte/icons/alert-triangle";
  import IconArrowLeft from "@tabler/icons-svelte/icons/arrow-left";
  import IconDeviceGamepad2 from "@tabler/icons-svelte/icons/device-gamepad-2";
  import IconFileDescription from "@tabler/icons-svelte/icons/file-description";
  import IconPackage from "@tabler/icons-svelte/icons/package";
  import IconRocket from "@tabler/icons-svelte/icons/rocket";
  import IconTerminal2 from "@tabler/icons-svelte/icons/terminal-2";
  import IconUserPlus from "@tabler/icons-svelte/icons/user-plus";
  import type { SessionList, SessionSummary } from "../../api/types";
  import Button from "$lib/console/Button.svelte";
  import InfoRow from "$lib/console/InfoRow.svelte";
  import Notice from "$lib/console/Notice.svelte";
  import Row from "$lib/console/Row.svelte";
  import SwitchRow from "$lib/console/SwitchRow.svelte";
  import { formatCount, formatSaved } from "$lib/state/format";
  import { pickFolder } from "$lib/api/tauri";
  import { api } from "../../api/tauri";
  import { fileFacts, groupFiles, sessionLine, stateWords } from "../../state/logs";
  import { logView } from "../../state/logview.svelte";
  import { REDACTED, copyablePath, personalSource } from "../../state/privacy";
  import { records } from "../../state/records.svelte";
  import { session as app } from "../../state/session.svelte";
  import PersonalRow from "./PersonalRow.svelte";

  // Logs (H7). First the sessions, newest first: when, how it ended, and
  // its warnings. Opening one shows "Start here" (what matters, a row
  // each), its files, the sources that hold personal information (always
  // in view with their tags).
  let { list }: { list: SessionList } = $props();

  let shown = $derived(logView.session);
  let count = $derived(list.sessions.length);
  let index = $derived(Math.min(logView.index, Math.max(0, count - 1)));
  let groups = $derived(shown ? groupFiles(shown.files) : null);
  let files = $derived(groups ? [...groups.start, ...groups.breaks] : []);
  let words = $derived(stateWords(shown?.state ?? null));
  let warnings = $derived(shown?.server_log?.levels.warn ?? null);
  let kinds = $derived(shown?.server_log?.unsupported.length ?? 0);
  let crashes = $derived(shown?.crash_dumps ?? null);
  let note = $state<{ kind: "done" | "warn"; text: string } | null>(null);
  let sourceNote = $state<{ kind: "done" | "warn"; text: string } | null>(null);

  const EA = personalSource("ea-desktop-logs")!;
  const CRASH = personalSource("crash-dumps")!;
  const RECORDING = personalSource("protocol-recording")!;

  function when(s: SessionSummary): string {
    if (!s.started_utc) return "Start unknown";
    const text = formatSaved(s.started_utc, new Date());
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  /** A session's row description: its status line, its message, its warnings. */
  function about(s: SessionSummary): string {
    return [
      s.profile_name ?? "Profile unknown",
      s.build ?? "Build unknown",
      sessionLine(s),
      outcome(s),
      s.message,
      ...s.warnings,
    ]
      .filter(Boolean)
      .join(" · ");
  }

  const ICONS: Record<string, Icon> = {
    "Session summary": IconFileDescription,
    "Server log": IconTerminal2,
    "Startup report": IconRocket,
    "Content preparation": IconPackage,
    "Account creation": IconUserPlus,
    "Game console": IconDeviceGamepad2,
  };
  const dots = {
    ready: "var(--status-ready)",
    warn: "var(--status-warn)",
    info: "var(--status-info)",
  };

  function openSession(i: number) {
    if (i !== logView.index) logView.step(i - logView.index);
    note = null;
    sourceNote = null;
    page.detail = true;
  }

  function step(by: number) {
    logView.step(by);
    note = null;
    sourceNote = null;
  }

  async function copyPath(path: string) {
    sourceNote = null;
    try {
      await navigator.clipboard.writeText(copyablePath(path, app.privacy));
      sourceNote = {
        kind: "done",
        text: app.hideUserName ? "Path copied, user name hidden." : "Path copied.",
      };
    } catch {
      sourceNote = { kind: "warn", text: "Could not reach the clipboard." };
    }
  }

  let includeDumps = $state(false);
  let exporting = $state(false);
  $effect(() => {
    void shown?.id;
    includeDumps = false;
  });
  function outcome(run: SessionSummary) {
    const code = run.game_exit_code;
    if (code == null) return "Game outcome unknown";
    if (code === 0) return "Game closed";
    return code >>> 0 === 0xc0000005
      ? "Game crash · 0xC0000005"
      : "Game exit · 0x" + (code >>> 0).toString(16).toUpperCase().padStart(8, "0");
  }
  async function exportSelected() {
    if (!shown || exporting) return;
    const id = shown.id,
      dumps = includeDumps;
    exporting = true;
    try {
      const dir = await pickFolder("Save this session report");
      if (dir) note = { kind: "done", text: "Saved " + (await api.exportSession(id, dir, dumps)) };
    } catch (e) {
      note = { kind: "warn", text: String(e) };
    } finally {
      exporting = false;
      includeDumps = false;
    }
  }
  async function openFolder() {
    if (!shown) return;
    note = null;
    try {
      await records.openSessionFolder(shown.id);
    } catch (e) {
      note = { kind: "warn", text: String(e instanceof Error ? e.message : e) };
    }
  }
</script>

{#snippet dot(state: string | null)}
  {@const tone = stateWords(state).dot}
  <span class="dot" style="background: {tone ? dots[tone] : 'var(--ps-dim)'}"></span>
{/snippet}

{#if !shown || !groups}
  <Notice>No sessions yet. Press Play, and each session's files show up here.</Notice>
{:else if !page.detail}
  <div class="ps-section">Newest first</div>
  {#each list.sessions as s, i (s.id)}
    <Row
      label={when(s)}
      description={about(s)}
      value={stateWords(s.state).label}
      chevron
      onclick={() => openSession(i)}
    >
      {#snippet icon()}{@render dot(s.state)}{/snippet}
    </Row>
  {/each}
  {#if list.truncated}<Notice>Older sessions exist beyond the newest {count}.</Notice>{/if}
{:else}
  <Row
    label="All Sessions"
    description="Every session, newest first."
    value="{index + 1} of {count}"
    onclick={() => (page.detail = false)}
  >
    {#snippet icon()}<IconArrowLeft size={20} stroke={1.8} aria-hidden="true" />{/snippet}
  </Row>

  <div class="ps-section">{when(shown)}</div>
  <InfoRow label="Result">
    <span class="status">{@render dot(shown.state)}{sessionLine(shown)}</span>
  </InfoRow>
  <InfoRow label="Game" value={outcome(shown)} />
  <InfoRow label="Profile" value={shown.profile_name ?? "Unknown"} />
  <InfoRow label="Server build" value={shown.build ?? "Unknown"} />
  <div class="buttons">
    <Button label="Newer Session" disabled={index <= 0} onclick={() => step(-1)} />
    <Button label="Older Session" disabled={index >= count - 1} onclick={() => step(1)} />
  </div>
  {#each shown.warnings as warning (warning)}<Notice kind="warn">{warning}</Notice>{/each}

  <div class="ps-section">Start here</div>
  {#if warnings !== null}
    {#if warnings > 0}
      <Row
        label="{formatCount(warnings)} {warnings === 1 ? 'Warning' : 'Warnings'}"
        description="Things the game asked for that your server doesn't answer yet. Usually harmless. Include them in bug reports."
        value={kinds > 0 ? `${kinds} ${kinds === 1 ? "kind" : "kinds"} · View` : "View"}
        chevron
        onclick={() => logView.open("server.stderr.log", "warn")}
      >
        {#snippet icon()}<span class="warn-icon"
            ><IconAlertTriangle size={20} stroke={1.6} aria-hidden="true" /></span
          >{/snippet}
      </Row>
    {:else}
      <InfoRow label="Warnings" value="None this session" />
    {/if}
  {/if}
  {#if shown.message}
    <InfoRow label={words.label} value={shown.message} stack />
  {/if}
  {#if crashes}
    {#if crashes.length > 0}
      <PersonalRow
        label="{crashes.length} {crashes.length === 1
          ? 'Game Crash Dump'
          : 'Game Crash Dumps'} This Session"
        holds={CRASH.holds}
        note="When the game crashes it saves a CrashDump file. It helps a bug report, but it can hold anything that was in the game's memory. {crashes
          .map((d) => d.name)
          .join(', ')}"
      />
    {:else}
      <InfoRow label="Crash dumps" value="None recorded" />
    {/if}
  {/if}

  <div class="ps-section">Files</div>
  {#each files as entry (entry.title)}
    {@const Glyph = ICONS[entry.title] ?? IconFileDescription}
    <Row
      label={entry.title}
      description="{entry.about} File: {entry.names.join(', ')}."
      value={fileFacts(entry)}
      chevron
      onclick={() => logView.open(entry.names[0]!)}
    >
      {#snippet icon()}<Glyph size={20} stroke={1.6} aria-hidden="true" />{/snippet}
    </Row>
  {/each}

  <div class="ps-section">Session records · request, stop and the session folder</div>
  {#each groups.deep as entry (entry.title)}
    <InfoRow label={entry.title} value={entry.names.join(", ")} mono stack />
  {/each}
  <InfoRow label="Session Folder" value={shown.directory} mono stack />

  <!-- Personal information is never folded away: the section and each
       source carry the tag and say what they hold. -->
  <div class="ps-section head">
    More sources
    <span class="pii-all"
      ><IconAlertTriangle size={14} stroke={2} aria-hidden="true" />All contain personal info</span
    >
  </div>
  <PersonalRow
    label={EA.title}
    holds={EA.holds}
    value={list.ea_desktop_logs?.exists ? "Copy Path" : "Not found"}
    onclick={list.ea_desktop_logs?.exists ? () => copyPath(list.ea_desktop_logs!.path) : undefined}
  />
  <PersonalRow
    label={CRASH.title}
    holds={CRASH.holds}
    value={crashes?.length && list.crash_dump_directory
      ? "Copy Path"
      : crashes
        ? "None this session"
        : "Not looked for"}
    onclick={crashes?.length && list.crash_dump_directory
      ? () => copyPath(list.crash_dump_directory!.path)
      : undefined}
  />
  <PersonalRow
    label={RECORDING.title}
    holds={RECORDING.holds}
    value={shown.runs_directory_exists ? "Copy Path" : "Off"}
    onclick={shown.runs_directory_exists ? () => copyPath(shown!.runs_directory) : undefined}
  />
  {#if sourceNote}<Notice kind={sourceNote.kind}>{sourceNote.text}</Notice>{/if}

  <SwitchRow
    label="Hide My User Name"
    description="Copied paths show {REDACTED}. Applies to everything Logs copies."
    bind:checked={app.hideUserName}
  />
  {#if !app.settings.server && crashes?.length}
    <SwitchRow
      label="Include memory dumps in this export"
      description="Dumps from this time window can contain personal data."
      bind:checked={includeDumps}
    />
  {/if}
  <div class="buttons">
    {#if !app.settings.server}<Button
        label="Export this session"
        disabled={exporting}
        onclick={exportSelected}
      />{/if}
    <Button label="Open Folder" disabled={!shown} onclick={openFolder} />
  </div>
  {#if note}<Notice kind={note.kind}>{note.text}</Notice>{/if}
{/if}

<style>
  .dot {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .status {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .status .dot {
    flex: 0 0 auto;
  }
  .warn-icon {
    display: grid;
    color: #ffd772;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }
  .pii-all {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 24px;
    padding: 0 10px;
    border-radius: 12px;
    background: rgba(255, 194, 51, 0.14);
    border: 1px solid rgba(255, 194, 51, 0.45);
    color: #ffd772;
    font-size: 13px;
    font-weight: 600;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    padding: 16px 18px 4px;
  }
</style>
