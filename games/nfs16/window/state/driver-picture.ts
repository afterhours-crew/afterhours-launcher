import { activeProfile } from "$lib/games/profile";
import { session } from "./session.svelte";

export function driverIdentity() {
  return session.settings.server ? null : activeProfile();
}

/**
 * The driver's portrait, as `Avatar` takes it: on this PC exactly the
 * launcher profile's own (its picture is drawn from the preset, never from
 * the name, so it is the same on every screen); on a server elsewhere one
 * drawn from that driver's name.
 */
export function driverPortrait(name: string): { src?: string; name: string; color?: string } {
  const player = driverIdentity();
  if (!player) return { name };
  return {
    ...(player.image ? { src: player.image } : {}),
    name: player.picture,
    color: player.picture,
  };
}
