<script lang="ts">
  import IconPencil from "@tabler/icons-svelte/icons/pencil";
  import IconUsers from "@tabler/icons-svelte/icons/users";
  import Avatar from "$lib/console/Avatar.svelte";
  import EmptyState from "$lib/console/EmptyState.svelte";
  import IconButton from "$lib/console/IconButton.svelte";
  import InfoRow from "$lib/console/InfoRow.svelte";
  import ProfileCard from "$lib/console/ProfileCard.svelte";
  import Row from "$lib/console/Row.svelte";
  import SavedDataActions from "$lib/console/SavedDataActions.svelte";
  import Tabs from "$lib/console/Tabs.svelte";
  import { navScope } from "$lib/console/focus";
  import type { ShownGame } from "$lib/state/games";
  import type { Person } from "$lib/state/profiles";
  import { router } from "$lib/state/router.svelte";

  // The player's profile, as the console's: the portrait and name, the tabs
  // with Edit Profile and Switch Profile as icons at their right, and an
  // Overview of cards. Where the console counts trophies, a game's own
  // numbers stand. Measured from a 1280 x 720 frame (design/console-kit.md,
  // "Portraits and activities").
  let {
    person,
    games,
    onEdit,
    onSwitch,
  }: {
    person: Person;
    games: readonly ShownGame[];
    onEdit: () => void;
    onSwitch: () => void;
  } = $props();
  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "games", label: "Games" },
  ];
  let tab = $derived(router.route.section === "games" ? "games" : "overview");

  /** A game's own profile page when it has one, else its first page. */
  function open(game: ShownGame) {
    const link = game.profileLinks?.[0];
    router.game(game.id, link?.section, link?.sub);
  }
</script>

<main class="profile" use:navScope={{ onBack: () => router.leavePlayer() }}>
  <header>
    <Avatar name={person.picture} color={person.picture} src={person.image} size={106} />
    <div class="who">
      <h1>{person.name}</h1>
      <p>Local profile</p>
    </div>
  </header>
  <div class="bar" data-nav-group data-nav-current data-nav-bar>
    <div class="tabs">
      <Tabs
        initialFocus
        label="Your profile"
        items={tabs}
        value={tab}
        onselect={(page) => router.go("player", page)}
      />
    </div>
    <div class="icons">
      <IconButton label="Edit Profile" onclick={onEdit}>
        {#snippet icon()}<IconPencil size={24} stroke={1.8} />{/snippet}
      </IconButton>
      <IconButton label="Switch Profile" onclick={onSwitch}>
        {#snippet icon()}<IconUsers size={24} stroke={1.8} />{/snippet}
      </IconButton>
    </div>
  </div>
  {#key tab}
    <section
      class="pane ps-enter"
      aria-label={tab === "games" ? "Profile games" : "Profile overview"}
      data-nav-group
    >
      {#if !games.length}
        <EmptyState
          title="No games yet"
          text="Games you add to this profile will appear here."
          action="Add a Game"
          onclick={() => router.go("add")}
        />
      {:else if tab === "overview"}
        <div class="cards">
          {#each games.slice(0, 3) as game (game.id)}
            <ProfileCard label={game.place} value={game.name} onclick={() => open(game)}>
              {#each game.stats as stat (stat.label)}
                <span class="stat"><b>{stat.value}</b><span>{stat.label}</span></span>
              {/each}
            </ProfileCard>
          {/each}
          <ProfileCard
            label="Games"
            value={String(games.length)}
            onclick={() => router.go("player", "games")}
          >
            <span class="covers">
              {#each games.slice(0, 3) as game (game.id)}
                {#if game.icon ?? game.cover}<img src={game.icon ?? game.cover} alt="" />{/if}
              {/each}
            </span>
          </ProfileCard>
        </div>
      {:else}
        {#each games as game (game.id)}
          <article>
            <div class="game">
              {#if game.icon ?? game.cover}<img src={game.icon ?? game.cover} alt="" />{/if}
              <h2>{game.name}</h2>
            </div>
            {#each game.profileDetails ?? [] as detail (detail.label)}
              <InfoRow
                label={detail.label}
                value={detail.value}
                stack={detail.path}
                mono={detail.path}
              />
            {:else}
              <InfoRow label="Save Location" value="Unavailable" />
            {/each}
            {#each game.profileLinks ?? [] as link (link.label)}
              <Row
                label={link.label}
                chevron
                onclick={() => router.game(game.id, link.section, link.sub)}
              />
            {/each}
            <SavedDataActions save={game.savedData} gameName={game.name} />
          </article>
        {/each}
      {/if}
    </section>
  {/key}
</main>

<style>
  /* Everything starts at x 115: the portrait, the tabs' words, the cards and
     the rows' words. The rows and the tabs carry their own inner room. */
  .profile {
    --edge: 115px;
    display: flex;
    flex: 1;
    min-height: 0;
    flex-direction: column;
    padding-top: 12px;
    color: var(--ps-text);
  }
  header {
    display: flex;
    align-items: center;
    gap: 22px;
    margin: 0 var(--edge) 36px;
  }
  .who {
    min-width: 0;
  }
  h1,
  h2,
  p {
    margin: 0;
    font-weight: 400;
  }
  h1 {
    font-size: 30px;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }
  p {
    margin-top: 6px;
    font-size: 16px;
    color: var(--ps-soft);
  }
  .bar {
    position: relative;
    z-index: 1;
    margin: 0 calc(var(--edge) - 14px);
    --ps-tab-font: 18px;
  }
  .icons {
    position: absolute;
    right: 0;
    top: -4px;
    display: flex;
    gap: 31px;
  }
  .pane {
    overflow-y: auto;
    min-height: 0;
    padding: 22px calc(var(--edge) - 18px) 24px;
  }
  .cards {
    display: flex;
    flex-wrap: wrap;
    gap: 23px;
    padding: 6px 18px 0;
  }
  .stat {
    display: flex;
    flex-direction: column;
    gap: 1px;
    font-size: 14px;
    color: var(--ps-soft);
  }
  .stat b {
    font-size: 20px;
    font-weight: 400;
    line-height: 1.25;
    color: var(--ps-text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .covers {
    display: flex;
    gap: 8px;
  }
  .covers img,
  .game img {
    width: 62px;
    height: 62px;
    object-fit: cover;
    border-radius: var(--ps-radius);
  }
  article + article {
    margin-top: 32px;
  }
  .game {
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 0 18px 12px;
  }
  h2 {
    font-size: 22px;
  }
</style>
