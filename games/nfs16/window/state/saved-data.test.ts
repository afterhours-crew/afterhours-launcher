import { render } from "svelte/server";
import { expect, it, vi } from "vitest";
import SaveData from "../views/profile/SaveData.svelte";
import { records } from "./records.svelte";
import { SAMPLE_PROFILE } from "./sample";
import { driverSave } from "./saved-data";

const mocks = vi.hoisted(() => ({
  actions: vi.fn(),
  api: { manageSave: vi.fn(), profile: vi.fn() },
  resumeHost: vi.fn(async () => {}),
  status: null as null | { state: string },
}));
vi.mock("$lib/api/tauri", () => ({ inTauri: true }));
vi.mock("../api/tauri", () => ({ api: mocks.api }));
vi.mock("./session.svelte", () => ({
  session: {
    info: { server: { capabilities: ["profile", "profile-saves"] } },
    settings: { server: null },
    get status() {
      return mocks.status;
    },
    resumeHost: mocks.resumeHost,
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

// Spec: GUI-SAV-004 (partly: the launcher's idle server is stopped for the change only)
it("hosts again after a save change, refused or not, and not after opening the folder", async () => {
  vi.clearAllMocks();
  records.profile = { kind: "ready", value: SAMPLE_PROFILE };
  mocks.api.profile.mockResolvedValue({ kind: "ok", value: SAMPLE_PROFILE });
  mocks.status = { state: "ready" };
  mocks.api.manageSave.mockResolvedValueOnce(null);
  await driverSave()!.openFolder();
  expect(mocks.resumeHost).not.toHaveBeenCalled();
  mocks.api.manageSave.mockRejectedValueOnce(new Error("The career changed."));
  await expect(driverSave()!.resetProgress()).rejects.toThrow("The career changed.");
  expect(mocks.resumeHost).toHaveBeenCalledTimes(1);
  mocks.api.manageSave.mockResolvedValueOnce("backup");
  await driverSave()!.resetProgress();
  expect(mocks.resumeHost).toHaveBeenCalledTimes(2);
  mocks.status = null;
  mocks.api.manageSave.mockResolvedValueOnce("backup");
  await driverSave()!.resetProgress();
  expect(mocks.resumeHost).toHaveBeenCalledTimes(2);
});

it("says the server is not ready instead of asking it to make room", async () => {
  vi.clearAllMocks();
  records.profile = { kind: "ready", value: SAMPLE_PROFILE };
  mocks.status = { state: "preparing" };
  await expect(driverSave()!.resetProgress()).rejects.toThrow(/starting or stopping/);
  expect(mocks.api.manageSave).not.toHaveBeenCalled();
  mocks.status = null;
});
