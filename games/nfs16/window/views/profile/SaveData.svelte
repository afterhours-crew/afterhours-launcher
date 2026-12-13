<script lang="ts">
  import SavedDataActions from "$lib/console/SavedDataActions.svelte";
  import { driverSave } from "../../state/saved-data";
  import IconFolderOpen from "@tabler/icons-svelte/icons/folder-open";
  import IconTable from "@tabler/icons-svelte/icons/table";
  import { api } from "../../api/tauri";
  import PiiBadge from "../../components/PiiBadge.svelte";
  import InfoRow from "$lib/console/InfoRow.svelte";
  import Notice from "$lib/console/Notice.svelte";
  import Row from "$lib/console/Row.svelte";
  import { formatCount } from "$lib/state/format";
  import { isLive } from "../../state/launchbar";
  import { sampleMode } from "$lib/state/preview";
  import { personalTable } from "../../state/privacy";
  import { baseName, saveFacts, tableDetail, tableEntries } from "../../state/profile";
  import { current, records } from "../../state/records.svelte";
  import { session } from "../../state/session.svelte";

  let load = $derived(records.profile);
  let profile = $derived(current(load));
  let entries = $derived(profile ? tableEntries(profile) : []);
  let progressTables = $derived(entries.filter((e) => e.group === "Progress").length);
  let tableId = $state<string | null>(null);
  let rawOpen = $state(false);
  let chosen = $derived(
    entries.find((e) => e.id === tableId) ??
      entries.find((e) => e.id === "GameplayStatsTable") ??
      entries[0] ??
      null,
  );
  let detail = $derived(profile && chosen ? tableDetail(profile, chosen.id) : null);
  // The identity table names the player: badged in the list and when open.
  const IDENTITY = personalTable("domain:identity")!;
  let chosenPersonal = $derived(chosen ? personalTable(chosen.id) : null);
  let facts = $derived(profile ? saveFacts(profile.save, new Date()) : null);
  let folder = $derived(
    profile
      ? profile.save.path.slice(0, -baseName(profile.save.path).length).replace(/[\\/]$/, "")
      : "",
  );
  const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
  let save = $derived(driverSave());
  let live = $derived(isLive(session.status?.state));
  let folderError = $state<string | null>(null);

  async function openData() {
    folderError = null;
    try {
      if (sampleMode) throw new Error("The browser preview cannot open folders.");
      await api.openFolder("data");
    } catch (e) {
      folderError = String(e instanceof Error ? e.message : e);
    }
  }
</script>

<div class="ps-section">Save file</div>
{#if facts}<InfoRow label="File" value="{facts.file} in {folder}" mono stack />{/if}
{#if save}
  <SavedDataActions {save} gameName="Need for Speed" />
{:else if !session.settings.server}
  <Row
    label="Open Data Folder"
    description="The folder your server keeps its saves in."
    chevron
    onclick={openData}
  >
    {#snippet icon()}<IconFolderOpen size={22} stroke={1.6} />{/snippet}
  </Row>
{/if}
{#if folderError}<Notice kind="warn">{folderError}</Notice>{/if}

{#if !profile}
  {#if load.kind === "error"}
    <Notice kind="warn">Could not read this save: {load.message}</Notice>
  {:else}
    <Notice>Reading the save…</Notice>
  {/if}
{:else if facts}
  {#if live && profile.active}
    <Notice kind="warn">Showing the last save your server committed.</Notice>
  {/if}
  <InfoRow label="Last Saved" value={capitalize(facts.saved)} />
  <InfoRow label="Times Saved" value={facts.generation} />
  <InfoRow label="Schema" value={facts.schema} />
  <InfoRow label="Size" value={facts.size} />
{/if}

{#if profile}
  <div class="ps-section">What's inside</div>
  {#if profile.warnings.length > 0}<Notice>{profile.warnings.join(" ")}</Notice>{/if}
  <InfoRow label="Driver, Bank and REP">
    <span class="with-badge">
      {#if profile.identity}<PiiBadge holds={IDENTITY} />{/if}
      {profile.identity ? `Persona ${profile.identity.persona_id}` : "Not in this save"}
    </span>
  </InfoRow>
  <InfoRow label="Cars and Parts" value="{formatCount(profile.counts.items)} items" />
  <InfoRow label="Wraps" value={formatCount(profile.counts.livery_records)} />
  <InfoRow
    label="Progress and Stats"
    value="{progressTables} {progressTables === 1 ? 'table' : 'tables'}"
  />

  <Row
    label="Raw Tables"
    description={rawOpen
      ? "Hides the tables read from this save."
      : "The tables the server reads from this save, for troubleshooting."}
    value={rawOpen ? "Hide" : "Show"}
    onclick={() => (rawOpen = !rawOpen)}
  >
    {#snippet icon()}<IconTable size={22} stroke={1.6} />{/snippet}
  </Row>
  {#if rawOpen}
    {#if entries.length === 0}
      <Notice>Without the game's content the server reads no tables from this save.</Notice>
    {:else}
      <div class="split">
        <div class="tables" role="group" aria-label="Tables" data-nav-group>
          {#each ["Progress", "Account"] as group (group)}
            {@const rows = entries.filter((e) => e.group === group)}
            {#if rows.length > 0}
              <span class="group">{group}</span>
              {#each rows as entry (entry.id)}
                <button
                  type="button"
                  class="table-row ps-hl"
                  data-nav
                  aria-current={chosen?.id === entry.id ? "true" : undefined}
                  onclick={() => (tableId = entry.id)}
                >
                  <span class="grow">{entry.label}</span>
                  {#if personalTable(entry.id)}<PiiBadge
                      holds={personalTable(entry.id)}
                    />{:else}<span class="hint">{entry.hint}</span>{/if}
                </button>
              {/each}
            {/if}
          {/each}
        </div>

        {#if detail}
          <div class="detail">
            <span class="detail-name"
              >{detail.title}{#if chosenPersonal}<PiiBadge holds={chosenPersonal} />{/if}</span
            >
            <span class="soft">{chosenPersonal ? `${chosenPersonal}. ` : ""}{detail.caption}</span>
            {#if detail.rows.length > 0}
              <div class="scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Column</th>
                      <th scope="col" class="right">Stored value</th>
                      <th scope="col">In the save</th>
                    </tr>
                  </thead>
                  <tbody>
                    {#each detail.rows as row (row.column)}
                      <tr>
                        <td>{row.column}</td>
                        <td class="right num">{row.value}</td>
                        <td class:dim={row.source !== "Stored"}>{row.source}</td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            {/if}
            {#if detail.note}<span class="soft">{detail.note}</span>{/if}
          </div>
        {/if}
      </div>
    {/if}
  {/if}
{/if}

<style>
  .soft {
    color: var(--ps-soft);
    font-size: 14px;
  }
  .with-badge {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .split {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    margin: 8px 18px;
  }
  .tables {
    flex: 0 0 250px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .group {
    padding: 10px 12px 4px;
    font-size: 13px;
    color: var(--ps-dim);
  }
  .table-row {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 40px;
    padding: 6px 12px;
    border-radius: var(--ps-radius);
    color: var(--ps-soft);
    text-align: left;
    font-size: 15px;
    background: transparent;
  }
  .table-row[aria-current="true"],
  .table-row:focus {
    color: var(--ps-text);
  }
  .table-row[aria-current="true"]:not(:focus) {
    background-color: rgba(255, 255, 255, 0.06);
  }
  .grow {
    flex: 1 1 auto;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .hint {
    font-size: 13px;
    color: var(--ps-dim);
  }
  .detail {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 16px;
    border-radius: var(--ps-radius);
    background: rgba(255, 255, 255, 0.04);
  }
  .detail-name {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 17px;
  }
  .scroll {
    overflow-x: auto;
  }
  table {
    width: 100%;
    min-width: 340px;
    border-collapse: collapse;
    font-size: 14px;
  }
  th {
    padding: 6px 10px;
    text-align: left;
    font-weight: 400;
    font-size: 13px;
    color: var(--ps-dim);
  }
  td {
    padding: 7px 10px;
    border-top: 1px solid var(--ps-line);
    color: var(--ps-soft);
    overflow-wrap: anywhere;
  }
  .right {
    text-align: right;
  }
  .num {
    color: var(--ps-text);
    font-variant-numeric: tabular-nums;
  }
  .dim {
    color: var(--ps-dim);
  }
</style>
