# Status: DRAFT (not approved)

Feature: Finding the previous career after Reset or Restore

  # Evidence [CONSTRUCTED]: docs/GAME-MODULES.md, Saved data actions.
  # A delayed profile read preserved the notice on Games and lost it on
  # Save Data for both replacements. A refused operation left both usable.
  @GUI-SAV-005
  Scenario: The result of a career replacement survives the profile refresh
    Given the player is managing a local career from Games or Save Data
    When the player confirms Reset or Restore for that career
    Then after a successful refresh the result still names the operation and driver
    And it shows where the launcher saved the previous progress
    But if the replacement was refused the player sees the reason and can try again
    And a refusal shows no success message or new recovery location
