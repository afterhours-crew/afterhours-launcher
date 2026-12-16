import { render } from "svelte/server";
import { expect, it, vi } from "vitest";
import SaveData from "../views/profile/SaveData.svelte";
import { records } from "./records.svelte";
import { SAMPLE_PROFILE } from "./sample";
import { driverSave } from "./saved-data";

const mocks = vi.hoisted(() => ({
  actions: vi.fn(),
  api: { manageSave: vi.fn(), profile: vi.fn() },
}));
vi.mock("$lib/api/tauri", () => ({ inTauri: true }));
vi.mock("../api/tauri", () => ({ api: mocks.api }));
vi.mock("./session.svelte", () => ({
  session: {
    info: { server: { capabilities: ["profile", "profile-saves"] } },
    settings: { server: null },
  },
}));
vi.mock("$lib/console/SavedDataActions.svelte", () => ({ default: mocks.actions }));

// Spec: GUI-SAV-005 (partly: the visible result still needs a window check)
it.each(["reset", "restore"])("keeps save actions mounted during %s refresh", async (action) => {
  vi.clearAllMocks();
  records.profile = { kind: "ready", value: SAMPLE_PROFILE };
  const save = driverSave()!;
  const next = { ...SAMPLE_PROFILE.save, generation: SAMPLE_PROFILE.save.generation + 1 };
  mocks.api.manageSave.mockResolvedValueOnce("backup-folder");
  let pending = "";
  mocks.api.profile.mockImplementationOnce(async () => {
    // At this point the change committed but the replacement profile has not arrived.
    pending = render(SaveData).body;
    return { kind: "ok", value: { ...SAMPLE_PROFILE, save: next } };
  });

  const path = await (action === "reset" ? save.resetProgress() : save.restoreCopy("test-point"));

  expect(pending).toContain("Reading the save");
  expect(mocks.actions).toHaveBeenCalledOnce();
  expect(mocks.actions.mock.calls[0]?.[1]).toMatchObject({ save: null });
  expect(path).toBe("backup-folder");
  expect(records.profile).toMatchObject({ kind: "ready", value: { save: next } });
});
