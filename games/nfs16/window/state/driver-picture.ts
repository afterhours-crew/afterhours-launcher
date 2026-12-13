import { activeProfile } from "$lib/games/profile";
import { session } from "./session.svelte";

export function driverIdentity() {
  return session.settings.server ? null : activeProfile();
}

export function driverPicture(): string | undefined {
  return driverIdentity()?.image;
}
