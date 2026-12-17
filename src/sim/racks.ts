/**
 * Room for a living sample (AW-269). The rover's sample cases are small, and everything in them ends
 * up in the ship's containment racks. So the crew won't take a sample the racks couldn't hold once it's
 * home: no sample is picked up only to be released at the ship.
 */
import { roverSpecimenSlots, shipSpecimenSlots } from "./perks";
import { specimenCount } from "./ship";
import type { GameState, RoverState } from "./state";

/** Specimen slots taken on the rover, if it's out. */
function outInTheField(state: GameState): number {
  const loc = state.location;
  if (loc.kind !== "surface" || !loc.rover) return 0;
  return specimenCount(loc.rover.specimens);
}

/** Free slots left in the ship's racks, counting what's already out in the field. */
export function rackRoom(state: GameState): number {
  return shipSpecimenSlots(state) - specimenCount(state.ship.specimens) - outInTheField(state);
}

/** Why the vehicle can't take a sample of this size (slots), or null if it can. */
export function specimenRoomBlocker(state: GameState, vehicle: RoverState, size = 1): string | null {
  if (specimenCount(vehicle.specimens) + size > roverSpecimenSlots(state)) {
    return `The rover's sample cases are full${size > 1 ? ` (it needs ${size} slots)` : ""}. Drop them off at the ship.`;
  }
  const room = rackRoom(state);
  if (size > room) {
    return room <= 0
      ? "The ship's containment racks are full, counting what's already in the sample cases."
      : `The ship's racks have room for only ${room} more sample${room === 1 ? "" : "s"}, counting what's in the sample cases${size > 1 ? `; this one needs ${size}` : ""}.`;
  }
  return null;
}
