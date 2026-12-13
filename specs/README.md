# Behaviour specs

What the desktop launcher must do, one Given/When/Then file per feature,
in the format and with the rules of the server's specs
(afterhours-crew/afterhours-2015, `specs/README.md`):

- The specs are the source of truth. Code does what a spec says; tests
  check that it does, and cite the scenario above each test
  (`// Spec: GUI-CMP-004`, or `// Spec: GUI-CMP-004 (partly: ...)`).
- Only the owner approves a file: in chat, for its exact version. A file
  whose first line says `# Status: DRAFT (not approved)` binds nobody yet.
- An approved file changes only through a proposal the owner approves
  (`specs/proposals/<name>.md`).
- Each scenario has one tag, `@GUI-AREA-number`, never changed or reused,
  and an evidence comment above it saying where the rule comes from.

## Files

```
specs/README.md                          this guide
specs/profiles/launcher-profiles.feature onboarding, identity, library and save locations (GUI-PRO)
specs/profiles/game-saves.feature      per-game identity, binding, Reset and Restore (GUI-SAV)
specs/sessions/play-history.feature      selected session history and export (GUI-RUN)
specs/story/prologue.feature             read-only NFS prologue progress and navigation (GUI-STY)
specs/storage/launcher-directory.feature self-contained storage and migration (GUI-DIR)
specs/components/game-components.feature a game's components (GUI-CMP)
```

The architecture the components follow, the API between the launcher and a
game, is in docs/GAME-MODULES.md ("The component API").

The [profile API](../docs/GAME-MODULES.md#launcher-profile-api) defines the identity and storage each game receives.
The profile and Story scenarios that involve the window can be exercised with a sample
driver in the browser preview. Use a desktop installation to verify native profile
switching and restart. Verifying two independent on-disk careers through actual play
requires the game.
