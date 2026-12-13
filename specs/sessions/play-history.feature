# Status: DRAFT (not approved)

Feature: Find and share a single local play session

  # Evidence [CONSTRUCTED]: Owner's version/timestamp-ID layout and portable UUID-only sessions.
  @GUI-RUN-001
  Scenario: Browse new and legacy runs together
    Given the data folder contains versioned sessions and older UUID folders
    When the player opens Sessions
    Then each available run can be selected by time and identified by the metadata recorded for it
    And opening that run's folder resolves the selected ID in its original location
    And unavailable historical metadata is labelled unknown

  # Evidence [CONSTRUCTED]: Selected export fixture in the NFS support adapter includes rotated stderr and a private API record.
  @GUI-RUN-002
  Scenario: Export a chosen run without private control records
    Given two sessions have logs and only one is selected
    When the player exports the selected session
    Then one archive identifies the profile, server build, time, game outcome and run ID
    And it contains a bounded summary and recognised log timelines including retained rotations
    And credentials, API records, raw environment, saves and other sessions are excluded
    And game memory dumps require explicit consent for that export

  # Evidence [CONSTRUCTED]: The garage run reported 0xC0000005 and a second run had no recorded game PID.
  @GUI-RUN-003
  Scenario: Attribute an exit to the process that produced it
    Given the supervisor recorded the game process exiting
    Then the history can show its exit code independently of the server's final state
    When the server stops without a recorded game outcome
    Then the game outcome is unknown
    And an exported Windows Application Error identifies the same executable, process ID, creation time, exception and exit window
    And a missing or ambiguous event supplies no faulting module
