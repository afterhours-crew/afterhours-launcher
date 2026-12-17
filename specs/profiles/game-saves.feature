# Status: DRAFT (not approved)

Feature: A launcher profile's game save

  # Evidence [CONSTRUCTED]: Owner's one-driver-per-profile decision and 0.6.3 account.json migration.
  @GUI-SAV-001
  Scenario: Allocate or adopt one persistent save for each profile and game
    Given two profiles with the same display name and two registered games
    When a game first needs local storage for a profile
    Then the launcher reserves an opaque save ID before asking the game to initialise it
    And retrying uses the same ID even after an interrupted launch
    And another game or profile receives a separate assignment
    When an existing installation has a valid selected legacy career
    Then the game adopts that career without copying its database or selecting another driver
    And a missing established save or a folder already claimed elsewhere reports a recovery error

  # Evidence [CONSTRUCTED]: Owner's console service model and the profile API in docs/GAME-MODULES.md.
  @GUI-SAV-002
  Scenario: Use the bound identity on every local launch and read
    Given a profile has edited its name or picture since the career was created
    When the player opens Driver details, Story, or starts local play
    Then the game reads the assigned career and projects the current identity for the game
    And on connection NFS uses the current name and picture within its supported format
    And a different selected remote server reports its own driver and story

  # Evidence [CONSTRUCTED]: Owner's full Reset and return-to-test-point workflow.
  @GUI-SAV-003
  Scenario: Restore a saved test point or start the same career again
    Given the profile's Games page displays a local career
    When the player saves a copy, progresses, and restores the copy for this career
    Then the saved test point becomes playable and the replaced progress has a recovery copy
    When the player confirms Reset for the named profile and game
    Then the next play begins at the game's fresh starting point under the same assignment
    And the result identifies a recoverable copy of the previous progress
    And other profiles, other games and the player's shared identity are preserved

  # Evidence [CONSTRUCTED]: Owner's idle-host maintenance requirements, 2026-12-13.
  @GUI-SAV-004
  Scenario: Make a confirmed change only while the preview is current and the writer is available
    Given a private local server started by this launcher is idle for the displayed career
    When the player confirms Reset or Restore
    Then the launcher can request an idle stop and wait for writer release
    And the game checks the save's identity and revision again before replacing it
    And that server runs again afterwards, whether the change was made or refused
    When another player is active, the host is shared or foreign, or stopping fails
    Then the player sees the reason and can retry after it is resolved
    And an older confirmation cannot overwrite newer progress
