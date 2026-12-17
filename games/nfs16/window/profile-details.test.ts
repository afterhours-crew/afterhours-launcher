import { afterEach, expect, it } from "vitest";
import { formatSaved } from "$lib/state/format";
import { game } from "./index";
import { records } from "./state/records.svelte";
import { SAMPLE_PROFILE } from "./state/sample";
import { session } from "./state/session.svelte";

const initialInfo = session.info;
const initial = session.settings;
const initialProfile = records.profile;
const folder = "/saves/player-two";
const remote = { url: "http://192.0.2.1:8080", token: "1".repeat(64) };

afterEach(() => {
  session.info = initialInfo;
  session.settings = initial;
  records.profile = initialProfile;
});

// Spec: GUI-PRO-011 (partly: the game supplies the path and time; rendering is a window check)
it.each([null, remote])("reports the selected source's actual file and last save", (server) => {
  session.settings = { ...initial, data_dir: folder, server };
  records.profile = { kind: "ready", value: SAMPLE_PROFILE };
  expect(game.profileDetails).toEqual([
    ...(server ? [{ label: "Save Host", value: server.url }] : []),
    {
      label: server ? "Save File on Server" : "Save File",
      value: SAMPLE_PROFILE.save.path,
      path: true,
    },
    { label: "Last Saved", value: formatSaved(SAMPLE_PROFILE.save.updated_at_utc!, new Date()) },
  ]);
});

// Spec: GUI-PRO-011 (partly: fallback rows for local, unknown and remote saves)
it("reports the local folder only for this PC when a save file is unavailable", () => {
  records.profile = { kind: "idle" };
  session.settings = { ...initial, data_dir: null, server: null };
  expect(game.profileDetails).toEqual([{ label: "Save Location", value: "Unavailable" }]);
  session.settings = { ...initial, data_dir: folder, server: null };
  expect(game.profileDetails).toEqual([{ label: "Save Data Folder", value: folder, path: true }]);
  session.settings = { ...initial, data_dir: folder, server: remote };
  expect(game.profileDetails).toEqual([
    { label: "Save Host", value: remote.url },
    { label: "Save Location", value: "Managed by the server" },
  ]);
});

// Spec: GUI-PRO-017 (partly: only a current local save offers file actions)
it("keeps local save management distinct from the game's own driver page", () => {
  session.settings = { ...initial, data_dir: folder, server: null };
  records.profile = { kind: "ready", value: SAMPLE_PROFILE };
  expect(game.savedData?.name).toBe(SAMPLE_PROFILE.identity?.display_name);
  expect(game.savedData?.readOnly).toMatch(/update/i);
  expect(game.profileLinks).toContainEqual({
    label: "Driver Profile",
    section: "profile",
    sub: "overview",
  });
  records.profile = { kind: "error", message: "Offline", last: SAMPLE_PROFILE };
  expect(game.savedData).toBeNull();
  records.profile = { kind: "ready", value: SAMPLE_PROFILE };
  session.settings = { ...initial, server: remote };
  expect(game.savedData).toBeNull();
  expect(game.profileLinks).toHaveLength(1);
});
