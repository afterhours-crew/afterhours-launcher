<script lang="ts">
  import IconAccessible from "@tabler/icons-svelte/icons/accessible";
  import IconDeviceGamepad2 from "@tabler/icons-svelte/icons/device-gamepad-2";
  import IconMoon from "@tabler/icons-svelte/icons/moon";
  import IconPlugConnected from "@tabler/icons-svelte/icons/plug-connected";
  import IconSettingsAutomation from "@tabler/icons-svelte/icons/settings-automation";
  import IconUser from "@tabler/icons-svelte/icons/user";
  import IconWifi from "@tabler/icons-svelte/icons/wifi";
  import IconWorld from "@tabler/icons-svelte/icons/world";
  import IconDeviceDesktop from "@tabler/icons-svelte/icons/device-desktop";
  import WindowControls from "$lib/components/WindowControls.svelte";
  import Avatar from "$lib/console/Avatar.svelte";
  import IconPencil from "@tabler/icons-svelte/icons/pencil";
  import EmptyState from "$lib/console/EmptyState.svelte";
  import IconButton from "$lib/console/IconButton.svelte";
  import PortraitRail from "$lib/console/PortraitRail.svelte";
  import ProfileCard from "$lib/console/ProfileCard.svelte";
  import Timeline from "$lib/console/Timeline.svelte";
  import Bar from "$lib/console/Bar.svelte";
  import Button from "$lib/console/Button.svelte";
  import CheckRow from "$lib/console/CheckRow.svelte";
  import ConsoleBackdrop from "$lib/console/ConsoleBackdrop.svelte";
  import ChoiceCards from "$lib/console/ChoiceCards.svelte";
  import Dialog from "$lib/console/Dialog.svelte";
  import Hints from "$lib/console/Hints.svelte";
  import OptionList from "$lib/console/OptionList.svelte";
  import OptionsMenu from "$lib/console/OptionsMenu.svelte";
  import PictureRow from "$lib/console/PictureRow.svelte";
  import Progress from "$lib/console/Progress.svelte";
  import Row from "$lib/console/Row.svelte";
  import Select from "$lib/console/Select.svelte";
  import SideMenu from "$lib/console/SideMenu.svelte";
  import Slider from "$lib/console/Slider.svelte";
  import SwitchRow from "$lib/console/SwitchRow.svelte";
  import TextField from "$lib/console/TextField.svelte";
  import Toast from "$lib/console/Toast.svelte";
  import { navScope } from "$lib/console/focus";
  import { setSound, soundOn } from "$lib/console/sound";
  import "$lib/console/console.css";
  import { router } from "$lib/state/router.svelte";

  // The console kit's test page (design/console-kit.md), laid out as a
  // console settings page: categories on the left, the components of the
  // highlighted one on the right, the buttons that work bottom right.
  // Arrows move, Enter selects, Escape goes back, O opens Options, T shows
  // a notification. Everything also works with the mouse.

  type Page = "rows" | "switches" | "choices" | "dropdowns" | "text" | "buttons";
  const PAGES: { id: Page; label: string }[] = [
    { id: "rows", label: "Settings rows" },
    { id: "switches", label: "Switches and checks" },
    { id: "choices", label: "Choices" },
    { id: "dropdowns", label: "Dropdowns and sliders" },
    { id: "text", label: "Text input" },
    { id: "buttons", label: "Buttons and overlays" },
  ];
  let portraitId = $state("crew");
  const portraits = [
    { id: "crew", label: "Jade" },
    { id: "speed", label: "Cobalt" },
    { id: "peach", label: "Ember" },
  ];
  const activities = [
    { id: "practice", label: "Practice", status: "Current", current: true, done: false },
    { id: "qualify", label: "Qualify", status: "Upcoming", current: false, done: false },
  ];
  let page: Page = $state("rows");

  let sounds = $state(soundOn());
  $effect(() => setSound(sounds));

  // Component state, so each control visibly works.
  let remotePlay = $state(true);
  let hdr = $state(false);
  let autoUpdate = $state(true);
  let trophies = $state(true);
  let screenshots = $state(false);
  let videos = $state(true);
  let profile = $state<"1" | "2" | "3" | "4" | "5">("3");
  let rest = $state<"optimized" | "low" | "custom">("optimized");
  let trigger = $state<"strong" | "medium" | "weak" | "off">("weak");
  let brightness = $state<"bright" | "medium" | "dim">("bright");
  let volume = $state(7);
  let haptics = $state(60);
  let name = $state("Snow");
  let wifi = $state("");
  let code = $state("");

  let dialog = $state(false);
  let progress = $state(false);
  let options = $state(false);
  let toast = $state<{ title: string; text: string } | null>(null);
  let said = $state("Nothing pressed yet");

  function notify(title: string, text: string) {
    toast = { title, text };
  }

  $effect(() => {
    const open = () => (options = true);
    const tri = () => notify("Notification", "Triangle shows a notification on this page.");
    window.addEventListener("console-options", open);
    window.addEventListener("console-triangle", tri);
    return () => {
      window.removeEventListener("console-options", open);
      window.removeEventListener("console-triangle", tri);
    };
  });

  $effect(() => {
    if (!progress) return;
    const timer = setTimeout(() => {
      progress = false;
      notify("Connected", "The internet connection test passed.");
    }, 4000);
    return () => clearTimeout(timer);
  });
</script>

<div class="kit" use:navScope={{ onBack: () => router.go("home") }}>
  <ConsoleBackdrop />
  <header data-tauri-drag-region>
    <h1>Component Kit</h1>
    <div class="window"><WindowControls /></div>
  </header>

  <div class="body">
    <SideMenu items={PAGES} bind:value={page} label="Components" />

    <section
      class="page"
      data-nav-group
      data-nav-first
      aria-label={PAGES.find((p) => p.id === page)?.label}
    >
      {#key page}
        <div class="ps-enter">
          {#if page === "rows"}
            <div class="ps-section">Settings</div>
            <Row label="Accessibility" chevron>
              {#snippet icon()}<IconAccessible size={22} stroke={1.6} />{/snippet}
            </Row>
            <Row label="Network" value="Connected" chevron>
              {#snippet icon()}<IconWifi size={22} stroke={1.6} />{/snippet}
            </Row>
            <Row label="Users and Accounts" chevron>
              {#snippet icon()}<IconUser size={22} stroke={1.6} />{/snippet}
            </Row>
            <Row label="System" chevron>
              {#snippet icon()}<IconSettingsAutomation size={22} stroke={1.6} />{/snippet}
            </Row>
            <Row label="Accessories" chevron>
              {#snippet icon()}<IconDeviceGamepad2 size={22} stroke={1.6} />{/snippet}
            </Row>
            <div class="ps-section">Registered networks</div>
            <Row label="Wired LAN 1" value="Connected">
              {#snippet icon()}<IconPlugConnected size={22} stroke={1.6} />{/snippet}
            </Row>
            <Row
              label="Set Time Until Controllers Turn Off"
              description="Rows can carry a line of explanation under their label."
              value="Don't Turn Off"
            />
            <Row label="A row that cannot be chosen now" disabled />
            <div class="ps-section">Items with a picture</div>
            <div class="pictures">
              <PictureRow title="Last trophy" onclick={() => notify("Trophy", "Pressed.")}>
                {#snippet picture()}<IconUser size={26} stroke={1.5} />{/snippet}
                Bronze · Earned yesterday
              </PictureRow>
              <PictureRow title="Add-on pack" onclick={() => notify("Add-on", "Pressed.")}>
                {#snippet picture()}<IconWorld size={26} stroke={1.5} />{/snippet}
                1.2 GB · Installed
              </PictureRow>
            </div>
          {:else if page === "switches"}
            <div class="ps-section">Switches</div>
            <SwitchRow
              label="UI Sounds"
              description="Ticks, select and back sounds as you move round the kit."
              bind:checked={sounds}
            />
            <SwitchRow label="Enable Remote Play" bind:checked={remotePlay} />
            <SwitchRow
              label="HDR"
              description="Switch rows flip with Cross or a click."
              bind:checked={hdr}
            />
            <SwitchRow label="Auto-Update" bind:checked={autoUpdate} />
            <div class="ps-section">Check boxes</div>
            <CheckRow label="Trophies" bind:checked={trophies} />
            <CheckRow label="Screenshots" bind:checked={screenshots} />
            <CheckRow label="Video Clips" bind:checked={videos} />
          {:else if page === "choices"}
            <div class="ps-section">Portraits</div>
            <PortraitRail
              items={portraits}
              label="Portraits"
              bind:highlighted={portraitId}
              onchoose={(id) =>
                notify("Portrait selected", portraits.find((item) => item.id === id)!.label)}
            >
              {#snippet portrait(id)}<Avatar name={id} color={id} size={202} />{/snippet}
            </PortraitRail>
            <div class="ps-section">Profile</div>
            <div class="profile-parts">
              <ProfileCard label="Games" value="116" onclick={() => notify("Games", "Opened")}>
                <span>Pictures or numbers</span>
              </ProfileCard>
              <IconButton label="Edit Profile" onclick={() => notify("Edit Profile", "Opened")}>
                {#snippet icon()}<IconPencil size={24} stroke={1.8} />{/snippet}
              </IconButton>
            </div>
            <EmptyState
              title="Nothing shared yet"
              text="What you share will appear here."
              action="Go to Media Gallery"
              onclick={() => notify("Media Gallery", "Opened")}
            />
            <div class="ps-section">Timeline</div>
            <Timeline label="Activities" items={activities} />
            <div class="ps-section">Adjust 3D Audio Profile</div>
            <OptionList
              label="3D audio profile"
              bind:value={profile}
              options={[
                { value: "1", label: "Type 1 (Higher)" },
                { value: "2", label: "Type 2" },
                { value: "3", label: "Type 3 (Default)" },
                { value: "4", label: "Type 4" },
                { value: "5", label: "Type 5 (Lower)" },
              ]}
            />
            <div class="ps-section">Power options for rest mode</div>
            <ChoiceCards
              label="Power options"
              bind:value={rest}
              options={[
                {
                  value: "optimized",
                  label: "Optimized Experience",
                  details: [
                    "Always applies the latest updates.",
                    "Turns on remotely when you connect.",
                  ],
                },
                {
                  value: "low",
                  label: "Low Power Use",
                  details: ["Uses the least power.", "Updates wait until you turn it on."],
                },
                {
                  value: "custom",
                  label: "Custom",
                  details: ["Choose each feature yourself."],
                },
              ]}
            >
              {#snippet icon(value)}
                {#if value === "optimized"}<IconPlugConnected size={52} stroke={1.2} />
                {:else if value === "low"}<IconMoon size={52} stroke={1.2} />
                {:else}<IconSettingsAutomation size={52} stroke={1.2} />{/if}
              {/snippet}
            </ChoiceCards>
          {:else if page === "dropdowns"}
            <div class="ps-section">Dropdowns</div>
            <Select
              label="Trigger Effect Intensity"
              bind:value={trigger}
              options={[
                { value: "strong", label: "Strong (Standard)" },
                { value: "medium", label: "Medium" },
                { value: "weak", label: "Weak" },
                { value: "off", label: "Off" },
              ]}
            />
            <Select
              label="Brightness of Controller Indicators"
              bind:value={brightness}
              options={[
                { value: "bright", label: "Bright (Standard)" },
                { value: "medium", label: "Medium" },
                { value: "dim", label: "Dim" },
              ]}
            />
            <div class="ps-section">Sliders · Cross to adjust, then left and right</div>
            <Slider label="Volume (Speaker for Controller)" bind:value={volume} min={0} max={10} />
            <Slider label="Vibration Intensity" bind:value={haptics} min={0} max={100} step={5} />
          {:else if page === "text"}
            <div class="ps-section">Text · Cross opens the on-screen keyboard</div>
            <TextField label="Online ID" bind:value={name} maxLength={16} />
            <TextField label="Password" bind:value={wifi} password placeholder="Enter password" />
            <TextField
              label="Redeem Code"
              bind:value={code}
              maxLength={12}
              placeholder="12 characters"
            />
          {:else}
            <div class="ps-section">Buttons</div>
            <div class="buttons">
              <Button label="OK" onclick={() => (said = "OK pressed")} />
              <Button label="Cancel" onclick={() => (said = "Cancel pressed")} />
              <Button label="Disabled" disabled />
            </div>
            <p class="said" aria-live="polite">{said}</p>
            <div class="ps-section">Progress</div>
            <div class="bars">
              <Bar value={0.35} label="A download a third done" />
              <Bar value={null} label="A download of unknown size" />
            </div>
            <div class="ps-section">Overlays</div>
            <Row label="Show a dialog" chevron onclick={() => (dialog = true)} />
            <Row label="Test Internet Connection" chevron onclick={() => (progress = true)} />
            <Row label="Open Options" value="O" onclick={() => (options = true)} />
            <Row
              label="Show a notification"
              value="T"
              onclick={() => notify("Trophy unlocked", "Component Kit · Pressed every button")}
            />
          {/if}
        </div>
      {/key}
    </section>
  </div>

  <footer>
    <span class="crumb">Component Kit</span>
    <Hints
      hints={[
        { glyph: "cross", label: "Select" },
        { glyph: "circle", label: "Back", action: () => router.go("home") },
        { glyph: "options", label: "Options", action: () => (options = true) },
        {
          glyph: "triangle",
          label: "Notification",
          action: () => notify("Notification", "Triangle shows a notification on this page."),
        },
      ]}
    />
  </footer>

  <!-- Overlays sit inside the page: the window lays out its own children. -->
  {#if dialog}
    <Dialog
      title="Delete this saved data?"
      onCancel={() => (dialog = false)}
      buttons={[
        {
          label: "Delete",
          action: () => {
            dialog = false;
            said = "Delete chosen in the dialog";
          },
        },
        { label: "Cancel", action: () => (dialog = false) },
      ]}
    >
      The highlight stays in here until the dialog closes. Circle cancels.
    </Dialog>
  {/if}

  {#if progress}
    <Progress text="Connecting to the internet…" onCancel={() => (progress = false)}>
      {#snippet steps()}
        <IconDeviceDesktop size={30} stroke={1.5} />
        <IconWifi size={30} stroke={1.5} />
      {/snippet}
    </Progress>
  {/if}

  {#if options}
    <OptionsMenu
      onClose={() => (options = false)}
      items={[
        { label: "Scan Networks", action: () => notify("Scanning", "Looking for networks.") },
        { label: "Wi-Fi Frequency Bands", value: "5 GHz", action: () => {} },
        { label: "UI Sounds", value: sounds ? "On" : "Off", action: () => (sounds = !sounds) },
        { label: "Back to Afterhours", action: () => router.go("home") },
      ]}
    />
  {/if}

  {#if toast}
    {#key toast}
      <Toast title={toast.title} text={toast.text} onGone={() => (toast = null)} />
    {/key}
  {/if}
</div>

<style>
  .bars {
    display: grid;
    gap: 14px;
    padding: 12px 18px;
  }
  .pictures {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 2px 12px;
  }
  .pictures :global(.art) {
    background: var(--ps-surface);
  }
  /* The console's settings background: dark grey-blue, a soft beam of light
     from the top left. */
  .kit {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    color: var(--ps-text);
    overflow: hidden;
  }
  header {
    position: relative;
    display: flex;
    justify-content: space-between;
    padding: 46px 64px 0;
  }
  h1 {
    margin: 0;
    font-size: 30px;
    font-weight: 300;
  }
  .window {
    position: absolute;
    top: 2px;
    right: 4px;
    transform: scale(0.8);
    transform-origin: top right;
    opacity: 0.75;
  }
  .body {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    display: grid;
    grid-template-columns: 300px minmax(0, 1fr);
    gap: 40px;
    padding: 32px 64px 0 84px;
  }
  .page {
    min-height: 0;
    overflow: auto;
    padding: 0 8px 40px 2px;
    max-width: 760px;
  }
  .page > :global(.ps-section:first-child) {
    margin-top: 0;
  }
  .buttons {
    display: flex;
    gap: 14px;
    padding: 8px 18px 4px;
  }
  .said {
    margin: 10px 18px 0;
    font-size: 14px;
    color: var(--ps-soft);
  }
  footer {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 64px 26px;
  }
  .crumb {
    font-size: 13px;
    padding-bottom: 6px;
    border-bottom: 2px solid rgba(255, 255, 255, 0.7);
  }
  .profile-parts {
    display: flex;
    align-items: flex-start;
    gap: 40px;
    padding: 6px var(--ps-inset) 16px;
  }
</style>
