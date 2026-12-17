import { inTauri, pickFolder } from "$lib/api/tauri";
import type { GameSaveData } from "$lib/games/module";
import { api } from "../api/tauri";
import { hasCapability } from "./capabilities";
import { activeProfile } from "$lib/games/profile";
import { isLive } from "./launchbar";
import { driverName } from "./profile";
import { records } from "./records.svelte";
import { session } from "./session.svelte";

export function driverSave(): GameSaveData | null {
  const profile = records.profile.kind === "ready" ? records.profile.value : null;
  if (!profile || !profile.save.path || session.settings.server) return null;
  const account = profile.account_id;
  const file = profile.save.path;
  const generation = profile.save.generation;
  const readOnly = !hasCapability(session.info?.server, "profile-saves")
    ? "Update the NFS server to 0.6.4 to manage progress."
    : isLive(session.status?.state) && (session.status?.game_running || session.status?.game_pid)
      ? "Close the game to manage this career."
      : null;

  // A copy or a replacement needs the save to itself, so the server stops an
  // idle host of this launcher for it. Host again, whether it worked or not.
  async function manage(action: "open" | "copy" | "restore" | "reset", destination?: string) {
    if (!inTauri) throw new Error("Open the desktop launcher to manage save files.");
    const state = session.status?.state;
    const hosting = action !== "open" && isLive(state);
    if (hosting && state !== "ready")
      throw new Error("Your server is starting or stopping. Try again in a moment.");
    try {
      return await api.manageSave(action, account, file, generation, destination);
    } finally {
      if (hosting) void session.resumeHost().catch(() => {});
    }
  }

  return {
    id: JSON.stringify([file, account, profile.save.generation]),
    name: activeProfile()?.name ?? driverName(profile) ?? "Driver",
    readOnly,
    openFolder: async () => {
      await manage("open");
    },
    saveCopy: async () => {
      if (!inTauri) throw new Error("Open the desktop launcher to save a copy.");
      const destination = await pickFolder("Save a copy of the NFS career");
      return destination ? manage("copy", destination) : null;
    },
    resetProgress: async () => {
      const recovery = await manage("reset");
      await records.refreshSelectedSave();
      return recovery;
    },
    chooseCopy: () => pickFolder("Choose the saved copy to restore"),
    restoreCopy: async (source) => {
      const recovery = await manage("restore", source);
      await records.refreshSelectedSave();
      return recovery;
    },
  };
}
