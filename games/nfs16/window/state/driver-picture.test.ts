import { afterEach, expect, it } from "vitest";
import { profiles } from "$lib/state/profiles.svelte";
import { emptyProfiles, putProfile } from "$lib/state/profiles";
import { emptySettings } from "../api/types";
import { driverPortrait } from "./driver-picture";
import { session } from "./session.svelte";

afterEach(() => {
  profiles.data = emptyProfiles();
  session.settings = emptySettings();
});

// Spec: GUI-PRO-015 (partly: driver screens, picture source and profile changes)
it("follows the active local picture on each read", () => {
  const remote = { url: "http://192.0.2.1:8000", token: "" };
  profiles.data = putProfile(emptyProfiles(), null, "Nova", "crew", "portrait-1");
  expect(driverPortrait("Driver").src).toBe("portrait-1");
  profiles.data = putProfile(profiles.data, 1, "Nova", "crew", "portrait-2");
  expect(driverPortrait("Driver").src).toBe("portrait-2");
  session.settings.server = remote;
  expect(driverPortrait("Driver")).toEqual({ name: "Driver" });
  session.settings = emptySettings();
  profiles.data = putProfile(profiles.data, null, "Other", "style");
  expect(driverPortrait("Driver").src).toBeUndefined();
});

// Spec: GUI-PRO-013 (partly: the game shows the identity's own preset)
it("draws a preset exactly as the launcher does, whatever the name", () => {
  // The launcher's own screens draw name = color = the preset's key.
  const preset = { name: "crew", color: "crew" };
  profiles.data = putProfile(emptyProfiles(), null, "Nova", "crew");
  expect(driverPortrait("Driver")).toEqual(preset);
  profiles.data = putProfile(profiles.data, 1, "Renamed", "crew");
  expect(driverPortrait("Driver")).toEqual(preset);
});
