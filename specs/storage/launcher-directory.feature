# Status: DRAFT (not approved)

Feature: Keep a launcher installation together for offline play

  # Evidence [CONSTRUCTED]: Owner's 0.6.5 requirement for both distributions.
  @GUI-DIR-001
  Scenario: Copy a prepared launcher and continue offline with the same profile
    Given an installation with multiple profiles, an active component and a rollback version
    When the player closes the launcher and its servers and copies the folder to another drive
    Then opening the copy uses its selected profile, avatar, assigned careers, settings and session history
    And the active component and its previous version can be used without downloading anything
    And the original installation and the new PC's user data can be unavailable

  # Evidence [CONSTRUCTED]: The 0.6.4 save registry records absolute locations and the first driver can use a custom location.
  @GUI-DIR-002
  Scenario: Import an earlier installation once
    Given an earlier launcher with installed components and profiles with local careers
    When a new installation first prepares its data directory
    Then it copies each profile's assigned game data, recovery copies and history
    And it preserves the relative association between each game, profile and career
    And an already prepared installation opens without importing another PC's data

  # Evidence [CONSTRUCTED]: Server writer ownership and the owner's preservation requirement.
  @GUI-DIR-003
  Scenario: Retry a failed migration without losing progress
    Given an earlier career whose writer is busy or whose assigned database is unavailable
    When the launcher attempts to import it
    Then startup identifies the problem and publishes no partial installation
    And the original career remains available for a later retry

  # Evidence [CONSTRUCTED]: Owner deprecated selection based on proximity to the game executable.
  @GUI-DIR-004
  Scenario: Keep the game installation independent of launcher storage
    Given the player runs the launcher from a writable folder
    When the player selects or changes the game install
    Then the launcher keeps its data directory beside its own executable
    And the game receives the current profile's data directory on each local run
