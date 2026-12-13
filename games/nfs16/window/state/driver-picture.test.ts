import { afterEach, expect, it } from "vitest";
import { profiles } from "$lib/state/profiles.svelte";
import { emptyProfiles, putProfile } from "$lib/state/profiles";
import { emptySettings } from "../api/types";
import { driverPicture } from "./driver-picture";
import { session } from "./session.svelte";

afterEach(() => {
  profiles.data = emptyProfiles();
  session.settings = emptySettings();
});

// Spec: GUI-PRO-015 (partly: driver screens, picture source and profile changes)
it("follows the active local picture on each read", () => {
  profiles.data = putProfile(emptyProfiles(), null, "Nova", "crew", "portrait-1");
  expect(driverPicture()).toBe("portrait-1");
  profiles.data = putProfile(profiles.data, 1, "Nova", "crew", "portrait-2");
  expect(driverPicture()).toBe("portrait-2");
  session.settings.server = { url: "http://192.0.2.1:8000", token: "" };
  expect(driverPicture()).toBeUndefined();
  session.settings = emptySettings();
  profiles.data = putProfile(profiles.data, null, "Other", "style");
  expect(driverPicture()).toBeUndefined();
});
