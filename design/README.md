# Design

`tokens.json` is the launcher's design system token file. `scripts/tokens.mjs`
turns it into `src/lib/styles/tokens.css`, so every color, radius, size and
type style is a CSS custom property or a `.t-<style>` class. Change tokens
there, never in components, then run `pnpm tokens`.

The screens follow the graphite boards of the "Preservation Launcher" canvas:
Garage (H1), Profile (G1b), Cars (H2), Save data (H3), Edit driver (H4),
World (H5), Host (H6), Logs (H7), the log viewer (H8), Settings (H9) and the
first run (H10). The rules, which apply to every screen:

- **Graphite, not glass.** Panels are opaque `graphite` with a
  `graphite-edge` border and one drop shadow, no blur and no highlight.
  Inside a panel, `graphite-raised` fills fields, chips, empty states and the
  selected row. Every view but the Garage dims the backdrop heavily; the
  header's pills and the Profile tabs are flat graphite.
- **Two text levels per panel.** Titles (`panel-title`, 18px; a view's
  title is `view-title`, 26px), then body at 16px/1.5 and secondary text
  at 14px in `ink-soft`. No text uses the faint grey; `ink-faint` is for
  disabled controls only.
- **Title case** for rows, tabs, buttons and screen titles, as the console's
  (`console-kit.md`); sentences stay sentences. Only event-type tags are uppercase.
- **Say what is coming, the same way everywhere.** Anything planned but not
  usable yet stays in view, marked "Coming in a future update" in the
  `upcoming` violet with a clock icon, never colour alone: the `Upcoming`
  pill where the feature will be (a row, a panel heading), the compact clock
  on a step or tab that cannot be picked yet (the Map
  tab), and one coming note (`ViewNote`) on a view whose main content is
  not here yet or that has several upcoming items. The note says what is
  coming as a short noun phrase; what already works sits beside it. Things
  with no plan are not shown.
- **Help behind an info button** (`InfoButton`): an ⓘ with an accessible
  name and a tooltip that opens on hover and on focus, instead of a sentence
  under every control.
- **Empty states are one line** (`EmptyLine`), such as "No driving stats
  yet". Rarely used sections wait behind a "Show more" row (`ShowMore`):
  SpeedList, more log sources, raw save tables, build details.
- **Numbers** sit right-aligned with tabular figures (`t-num`, `t-big`).
  Identical cars share a row: "Volvo 242 (1975) × 4".
- **Layout:** 24px panel padding, running text kept to about 65 characters
  a line, and single columns for World, Settings and Edit driver.
- **Personal info is impossible to miss.** A source that holds it (EA
  Desktop logs, game crash dumps, protocol recordings, the save's identity)
  carries the amber `PiiBadge` with an icon and the words "Personal info",
  plus a line saying what it holds; never colour alone. Such sources are
  never folded away. One-press support reports omit these sources. "Hide my user name" (on by default) puts %USERNAME% in
  place of the Windows user name in everything the launcher copies
  (`games/nfs16/window/state/privacy.ts`).
- One accent button per screen: Play, Connect or Next, in the game logo's
  blue (`play`). The Afterhours mark keeps its own orange (`brand`).
- **Window buttons stay apart from the profile.** Minimize, Maximize (Restore
  while maximized) and Close sit at the far right of the header after a
  divider, never inside the profile pill, with the Windows glyphs, square
  hovers and a red Close (`window-close`). They share the profile's row and
  centre line, so they wrap with it at the narrowest window.
- Color means event type or status, and a status is always a word plus a dot.
- All text is DM Sans. Every target is at least 38px tall with a visible
  focus ring, so the launcher works with a gamepad.
- Voice: like a crew member texting you. Short, plain, specific. A disabled
  Play says why.

`app-icon-1024.png` is the source for the generated `src-tauri/icons`.

## Console design language (branch `feature/console-dashboard`)

The launcher follows a console dashboard concept (four reference images: a
home with a row of game tiles, and a game's page). Measurements below are at
the 1280 × 800 window; the selection ring is `--ring` (app.css).

- **Top row** (`TopBar`, every screen but a setup): the Afterhours mark and
  name on the left, where a console puts its user (the driver belongs to the
  game); the profile avatar and time on the right, then the window's buttons. The middle is
  empty but for the update icon while a launcher update waits; Settings and
  About are reached from the home row's Settings tile.
- **Home.** No tab row: the tile row (`GameRail`) sits under the top row,
  one 168 px tile per added game, then a ＋ tile while a supported game is
  still to be added, then a Settings tile; the selected tile is 198 px with
  the ring, and the row slides so it always stands first at the margin with
  the previous tile peeking in. Under it, the selected tile's name: for a
  game, three numbers (server, REP level, last session). The game's art
  fills the window behind (fading in when its tile is selected); on the ＋
  and Settings tiles the launcher's own background (light and particles)
  fades in, as on their pages. The key hints along the bottom (`HintBar`)
  are the actions, and are buttons for the mouse: Enter (or Down) opens the
  tile, O opens the game's page.
- **A game's hub** (`GameHub`), as the console's: Enter on a game shrinks
  the whole row to small tiles along the top and shows the game below: its
  name, Play, a "…" button for its page, and cards for the driver, story,
  last session, server and garage, each opening that section. The row is
  the same one, never drawn anew: its tiles shrink and slide into place
  (360 ms) while the game's details fade in below. Left and right along the
  small row change game; Circle grows the row back. Coming back to the hub
  from a page, it all simply fades in.
- **A game's page** (`GamePage`). The game's art in a band across the top
  (274 px, behind the top row; slate `#262a33` below). On it, the game's name
  and its numbers (server, REP level, bank); the game's tile (its own `.exe`
  icon) rides over the band's edge. Under the tile, the menu of everything
  that belongs to the game: Overview, Driver, World, Map, Server, Logs, Game
  files; the current one ringed. The section opens beside it under its name
  and an underline, flat on the slate (the sections' panels lose their boxes
  here). Esc goes back, P plays.
- **Adding a game.** The launcher starts with no games. ＋ or Add a game
  shows the supported games as covers; Set up runs that game's setup, full
  window (find the game, check the files, make the driver, ready). Only a
  finished setup puts the game on the row. In the desktop window Need for
  Speed counts as added once `first_run_done` is saved.
- **Settings** keeps what belongs to the launcher (Discord, updates, about);
  the game folder, data folder and servers moved to the game's Game files.

Games and their words are pure functions in `src/lib/state/games.ts`, tested
in `games.test.ts`; which games are added and their icons live in
`src/lib/state/library.svelte.ts`; the icon is read by `game_icon`
(`games/nfs16/backend/icon.rs`).
