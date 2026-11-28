/**
 * Test scenarios: ready-made starts for playtesting one part of the game without playing up to it. Opened from the
 * title screen with a URL parameter (?scenario=pirate), like ?cinematics=all for the endings.
 */
import { HULLS_BY_ID } from "../data/hulls";
import { bodyPosition } from "./bodies";
import { landingAccess } from "./environment";
import { hullPrice } from "./fleet";
import { outposts } from "./outposts";
import { effectiveStats } from "./perks";
import { log, newGame, type GameState } from "./state";
import { World } from "./world";

export type ScenarioId = "pirate";

export const SCENARIOS: Record<ScenarioId, { title: string; blurb: string }> = {
  pirate: {
    title: "Pirate start",
    blurb: "The stock freighter in orbit over a world with a pirate's den, the Freebooters' trust, and the credits for a Corsair.",
  },
};

/**
 * A pirate's start (AW-297): a new career in the stock freighter, parked in orbit over the nearest world with a
 * Freebooter den it can land on. The Freebooters trust you (the tower clears you, and they'll sell you a Corsair),
 * and there's enough in the account for the Corsair with some to spare. Null if this seed's Verge has no den the stock
 * freighter can land on; with no seed, the first seed that has one.
 */
export function pirateScenario(seed?: number): GameState | null {
  // Few Verges have a den the stock freighter can land on: without a seed, take the first that does.
  if (seed === undefined) {
    for (let s = 1; s <= 200; s++) {
      const found = pirateScenario(s);
      if (found) return found;
    }
    return null;
  }
  const state = newGame({ seed });
  const world = new World(seed, state.worldGen ?? 1);
  const ratings = effectiveStats(state).ratings;
  const den = outposts(world).find((o) => o.clan === "freebooters" && landingAccess(world.body(o.bodyId).body, ratings).ok);
  if (!den) return null;
  const { detail, body } = world.body(den.bodyId);
  state.reputation = { ...(state.reputation ?? {}), freebooters: 55 };
  const corsair = HULLS_BY_ID.get("corsair");
  state.credits = (corsair ? hullPrice(state, corsair) : 200_000) + 30_000;
  state.location = { kind: "space", systemId: den.systemId, pos: bodyPosition(detail, body, state.time), orbiting: den.bodyId };
  if (!state.visitedSystems.includes(den.systemId)) state.visitedSystems.push(den.systemId);
  if (!state.scannedBodies.includes(den.bodyId)) state.scannedBodies.push(den.bodyId);
  state.ship.fuel = effectiveStats(state).fuelCapacity;
  log(state, "info", `Test scenario: in orbit over ${body.name}. ${den.name} is in region ${den.region + 1}; land there to buy the Corsair.`);
  return state;
}

export function scenario(id: string, seed?: number): GameState | null {
  return id === "pirate" ? pirateScenario(seed) : null;
}
