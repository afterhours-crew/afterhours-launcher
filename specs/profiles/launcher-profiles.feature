# Status: DRAFT (not approved)

Feature: Local launcher profiles

  A player chooses one local launcher identity. Its library and each game's
  local settings and saves belong to that identity. Games can read the
  identity and supply their own save information through docs/GAME-MODULES.md.

  # Evidence [CONSTRUCTED]: Owner's first-run request, 2026-12-12. Profiles.svelte and
  # App.svelte implement the welcome, picture, name and return to Home.
  @GUI-PRO-001
  Scenario: Create the first profile and resume it on the next launch
    Given the launcher has no local profiles
    When the player opens it
    Then the welcome screen offers Create Profile before the player reaches Home
    When the player chooses a picture, enters a name and confirms Create Profile
    Then Home opens with that name and picture as the active profile
    And starting the launcher again opens Home with the same profile

  # Evidence [CONSTRUCTED]: docs/GAME-MODULES.md and src-tauri/src/profiles.rs
  # define first-profile migration and storage scoped by both profile ID and game ID.
  @GUI-PRO-002
  Scenario: The first profile inherits an existing career and additional profiles have separate storage
    Given a game had settings and a local save before launcher profiles existed
    When the player creates the first profile
    Then that game's settings and local save are available to it at their existing locations
    When the player creates a second profile
    Then it has its own initially empty library and its own default local storage for each game
    And adding a game for it does not add that game to another profile's library
    And a game component installed on this PC is available to both profiles
    And switching back restores the first profile's library, settings and local save

  # Evidence [CONSTRUCTED, OBSERVED]: Owner request and 0.6.2 browser fixture, 2026-12-12.
  # Imported a PNG and reloaded: the header and top bar both rendered the stored thumbnail.
  # AvatarPicker.svelte defines the crop and profiles.rs persists it in the desktop registry.
  @GUI-PRO-003
  Scenario Outline: Import a custom picture while <action>
    Given the player is choosing a profile picture while <action>
    When the player picks a readable PNG, JPEG or WebP image and saves the profile
    Then the chooser, profile header and top-bar avatar show a square crop from the centre of that image
    And the same picture appears after the original file moves and the launcher reopens

    Examples:
      | action                      |
      | creating a profile          |
      | editing an existing profile |

  # Evidence [CONSTRUCTED]: Owner's per-game save-location request, 2026-12-12.
  # PlayerProfile.svelte renders the added games and their GameModule.profileDetails rows.
  @GUI-PRO-004
  Scenario: The Games tab lists the active profile's games and the details each game supplies
    Given the active profile has added games A and B and only another profile has added game C
    When the player opens Games on their profile
    Then the page lists A and B with each game's own name and details
    And game C is absent
    And an added game that supplies no details shows Save Location as Unavailable

  # Evidence [CONSTRUCTED, OBSERVED]: Owner decision and 0.6.2 branch build cdbd1ef, 2026-12-12.
  # Edit Profile and Switch Profile as icons beside the tabs follow the console's profile page
  # (design/console-kit.md, Portraits and activities).
  # In the browser fixture the avatar was beside the clock; click and Up then Enter both opened Overview.
  @GUI-PRO-005
  Scenario: The top-right avatar opens the active profile's Overview
    Given the launcher has an active profile
    When the player opens Home
    Then its avatar sits at the top right immediately to the left of the clock
    When the player clicks the avatar or reaches it with the directional controls and selects it
    Then Overview opens with the active name and picture, game count, Edit Profile and Switch Profile
    And Back returns to Home
    When the player opens the avatar from a game's page instead
    Then Back returns to that game's page

  # Evidence [CONSTRUCTED]: Profiles.svelte, PortraitRail.svelte and src/app.css implement
  # highlight, confirmation and the launcher's reduced-motion preference.
  @GUI-PRO-006
  Scenario: Browsing portraits keeps the active identity until a choice is confirmed
    Given two profiles exist and the player opens Switch Profile
    When the player moves the highlight from the active portrait to the other portrait
    Then the highlighted portrait is centred and enlarged while the original profile remains active
    And pressing on past the last portrait keeps the highlight on it
    And with reduced motion enabled the same highlight moves into place without animation
    When the player confirms the other portrait
    Then the launcher reopens with the chosen profile active
    And game operations issued by the previous launcher instance keep their original profile's storage

  # Evidence [CONSTRUCTED]: Profiles.svelte edits a draft. putProfile in state/profiles.ts
  # trims the name and keeps an edited profile's ID and the existing active selection.
  @GUI-PRO-007
  Scenario: Renaming affects only the saved identity
    Given the player opens Edit Profile for an existing identity
    When the player changes its name and backs out before saving
    Then the saved name is unchanged
    When the player saves a valid name with spaces at its ends
    Then that identity shows its trimmed name with the same games and saves
    And editing an inactive profile keeps the current profile active and returns to the chooser
    And an empty name, an all-space name or a name longer than 32 characters cannot be saved

  # Evidence [CONSTRUCTED]: AvatarPicker.svelte and Profiles.svelte keep picture changes
  # in the editor until Save changes. A preset can replace an imported image.
  @GUI-PRO-008
  Scenario: Replacing a picture requires a successful choice and a save
    Given a profile already has a custom picture
    When the player cancels the file chooser or picks an unreadable image
    Then the previous picture is retained
    And an unreadable image shows a message and lets the player choose again
    When the player confirms a preset portrait and saves changes
    Then the preset replaces the custom image the next time the profile opens

  # Evidence [CONSTRUCTED]: App.svelte saveProfiles and the NFS module's beforeProfileSwitch
  # check component work, launcher updates and game sessions before changing the active ID.
  @GUI-PRO-009
  Scenario Outline: A profile switch waits while <work>
    Given two profiles exist and <work>
    When the player tries to activate the other profile
    Then the launcher gives a reason and keeps the original profile active
    And the player can retry the switch when that work has finished
    And a local server that was stopped for the switch runs again

    Examples:
      | work                                  |
      | a component installation is under way |
      | a launcher update holds play          |
      | the game is running                   |

  # Evidence [CONSTRUCTED]: Profiles.svelte removal dialog, removeProfile and
  # src-tauri/src/profiles.rs. Only registry entries are removed and their IDs are retired.
  @GUI-PRO-010
  Scenario Outline: Removing a profile preserves its game files
    Given the player is editing <profile>
    When the player requests removal
    Then the confirmation names the profile and explains that its saved game files stay on this PC
    And cancelling leaves the profile selectable
    When the player confirms removal
    Then that identity disappears from the chooser and <outcome>
    And its game files stay on disk and a newly created profile gets a different ID

    Examples:
      | profile                             | outcome                           |
      | an inactive profile                 | the current profile stays active  |
      | the active profile with others left | the first remaining profile opens |
      | the last profile                    | the welcome screen opens          |

  # Evidence [CONSTRUCTED]: games/nfs16/window/index.ts uses the active save reported by
  # the selected local or remote source. backend/reads.rs selects that source.
  @GUI-PRO-011
  Scenario Outline: Need for Speed identifies where the active save is held
    Given Need for Speed is in the active profile's library and <source>
    When the player opens the profile's Games tab
    Then the game reports <location>
    And when a save supplies its last-save time the game displays that time

    Examples:
      | source                                             | location                                       |
      | this PC reports a save file                        | Save File with the full reported path          |
      | this PC has a data folder but reports no save file | Save Data Folder with the effective folder     |
      | this PC reports neither a file nor a folder        | Save Location as Unavailable                   |
      | the selected remote server reports a save file     | its host and Save File on Server with its path |
      | the selected remote server reports no save file    | its host and Managed by the server             |

  # Evidence [CONSTRUCTED]: PlayerProfile.svelte routes the empty Games tab to AddGame.
  @GUI-PRO-012
  Scenario: An empty library offers the game's usual setup path
    Given the active profile has added no games
    When the player opens its Games tab
    Then the page says no games have been added to this profile and offers Add a Game
    When the player selects Add a Game
    Then the launcher opens the list of supported games

  # Evidence [CONSTRUCTED]: Owner's multi-game API requirement, 2026-12-12.
  # lib/games/profile.ts, src-tauri/src/profiles.rs and games/nfs16/window/Setup.svelte.
  @GUI-PRO-013
  Scenario: Games read one stable launcher identity and keep their own character
    Given an active launcher profile
    When a game reads the active identity in its window or its native module
    Then it receives the active profile's ID, name, preset and optional custom picture
    And its screens draw the same portrait as the launcher's own
    And a saved rename keeps the same ID and is visible on the next read
    When Need for Speed sets up or starts the local game
    Then the driver uses the current name within 16 UTF-16 units and 32 UTF-8 bytes
    And setup requires no separate driver name or picture
    And subsequent edits keep the original career ID

  # Evidence [CONSTRUCTED]: src-tauri/src/profiles.rs locks the registry and checks the
  # previous revision before writing it. The caller displays a conflicting-write error.
  @GUI-PRO-014
  Scenario: A stale editor cannot replace changes saved by another window
    Given two windows have read the same profile registry
    When one saves an edit and the other tries to save its older copy
    Then the second save is refused with a message to reopen the launcher
    And reopening shows the first window's saved edit

  # Evidence [CONSTRUCTED]: Owner's custom NFS portrait request, 2026-12-12.
  # The NFS driver settings select the picture used in its screens and on the next local play.
  @GUI-PRO-015
  Scenario: A local driver can use the current launcher profile's custom picture
    Given the active profile has an imported picture and uses this PC's server
    When the player opens Need for Speed setup or views the active driver
    Then the launcher shows that picture by default
    When the player starts a local game with a server that supports driver pictures
    Then the game can read the selected driver's square PNG from this profile's game directory
    When the player replaces the profile picture
    Then the next local play uses the replacement
    When the player removes the custom picture from their launcher profile
    Then the launcher shows their preset and the next local play clears the exported picture
    And other profiles and earned progress are preserved

  # Evidence [CONSTRUCTED]: Owner's game-specific profile request. GameModule.profileLinks supplies destinations.
  @GUI-PRO-016
  Scenario: Open a game's own profile and return to the main profile
    Given the active profile has added a game with a profile page
    When the player chooses its profile link on the Games tab
    Then the game's own profile page opens for the current player
    And Back returns to the main profile's Games tab
    And a game that supplies no link has no profile link on its entry

  # Evidence [CONSTRUCTED]: Owner's open, save and delete request. GameModule.savedData and the NFS save-data command.
  @GUI-PRO-017
  Scenario: Manage the selected game's local save from the main profile
    Given the active profile has a local career and its game supports file management
    When the player opens the save folder or saves a copy to a chosen folder
    Then the game opens the career's containing folder or reports the separate saved copy
    When the player chooses Reset Progress
    Then a confirmation names the profile and game and Cancel keeps the save
    When the player confirms Reset
    Then the game resets this career and reports the location of its recovery copy
    And other careers, saved copies and the launcher identity remain available
    And a remote driver's entry offers its profile link without local file operations
