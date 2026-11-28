/**
 * The nearest safe haven (AW-295): where a ship low on plicite can still get fuel. The Intrepid always counts (the
 * Exchange advances fuel on the note); an outpost counts if the captain knows of it, its clan will deal with them,
 * and they can pay for enough fuel there to get home afterwards. The cost of each trip follows the real moves step
 * by step (ascent, flight to the edge, fold, flight in, descent), with a damaged drive's thirst on every burn and fold.
 */
import { CLAN_NAMES } from "../data/ship";
import { crewBonuses } from "./crew";
import { driveFuelMult } from "./combat";
import { bodyPosition } from "./bodies";
import { distanceLy, positionOf } from "./galaxy";
import { FOLD_FUEL_PER_T_LY, IN_SYSTEM_FUEL_PER_AU_PER_KT, shipPosition, surfaceBurnFuel } from "./actions";
import { denClearanceChance, knownOutposts, type Outpost } from "./outposts";
import { outpostFuelPrice } from "./outpostservices";
import { effectiveStats } from "./perks";
import { clanRefuses } from "./reputation";
import { shipMassT } from "./ship";
import type { GameState } from "./state";
import { dist, type Vec2 } from "./units";
import type { World } from "./world";

export interface Haven {
  kind: "intrepid" | "outpost";
  /** "the Intrepid", or the outpost's name. */
  name: string;
  /** Plicite to get there from here, damaged drive included. */
  fuel: number;
  outpost?: Outpost;
}

/** Per-unit costs of moving this ship now: fold fuel per ly, flight fuel per AU (both with the drive's damage). */
function rates(state: GameState): { perLy: number; perAU: number } {
  const stats = effectiveStats(state);
  const mass = shipMassT(state.ship, stats);
  const crew = crewBonuses(state);
  const drive = driveFuelMult(state);
  return {
    perLy: FOLD_FUEL_PER_T_LY * mass * crew.foldFuel * drive,
    perAU: IN_SYSTEM_FUEL_PER_AU_PER_KT * (mass / 1000) * crew.flightFuel * drive,
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const radius = (p: Vec2) => Math.hypot(p.x, p.y);

/** Fuel to leave where the ship is for a fold: off the ground, then out to the system's edge. 0 at the Intrepid or in deep space. */
function fuelToFoldOut(state: GameState, world: World): number {
  const loc = state.location;
  if (loc.kind === "intrepid" || loc.kind === "deep") return 0;
  const ascent = loc.kind === "surface" ? surfaceBurnFuel(state, world.body(loc.bodyId).body) : 0;
  const pos = shipPosition(state, world) as Vec2;
  const toEdge = Math.max(0, world.system(loc.systemId).edgeAU - Math.hypot(pos.x, pos.y));
  return ascent + rates(state).perAU * toEdge;
}

/** Fuel to get from here back to the Intrepid. */
export function fuelToIntrepid(state: GameState, world: World): number {
  const loc = state.location;
  if (loc.kind === "intrepid") return 0;
  const from = loc.kind === "deep" ? loc.pos : positionOf(world.galaxy, loc.systemId);
  return round1(fuelToFoldOut(state, world) + rates(state).perLy * dist(from, positionOf(world.galaxy, "intrepid")));
}

/** Fuel to get from here to an outpost's pad, or null if its star is beyond one fold. */
export function fuelToOutpost(state: GameState, world: World, o: Outpost): number | null {
  const loc = state.location;
  const { detail, body } = world.body(o.bodyId);
  const descent = surfaceBurnFuel(state, body);
  const r = rates(state);
  if (loc.kind === "surface" && loc.bodyId === o.bodyId) {
    // Already beside it, or elsewhere on the same world: up and back down.
    return round1(loc.region === o.region ? 0 : surfaceBurnFuel(state, body) + descent);
  }
  if (loc.kind !== "intrepid" && loc.kind !== "deep" && loc.systemId === o.systemId) {
    const ascent = loc.kind === "surface" ? surfaceBurnFuel(state, world.body(loc.bodyId).body) : 0;
    const from = shipPosition(state, world) as Vec2;
    const orbiting = loc.kind === "space" && loc.orbiting === o.bodyId;
    const flight = orbiting ? 0 : r.perAU * dist(from, bodyPosition(detail, body, state.time));
    return round1(ascent + flight + descent);
  }
  const fromId = loc.kind === "intrepid" ? "intrepid" : loc.kind === "deep" ? null : loc.systemId;
  const from = fromId ? positionOf(world.galaxy, fromId) : (loc as { pos: Vec2 }).pos;
  const ly = dist(from, positionOf(world.galaxy, o.systemId));
  if (ly > effectiveStats(state).foldRangeLy) return null;
  const inbound = Math.max(0, detail.edgeAU - radius(bodyPosition(detail, body, state.time)));
  return round1(fuelToFoldOut(state, world) + r.perLy * ly + r.perAU * inbound + descent);
}

/** Fuel to get home to the Intrepid from an outpost's pad (to know whether its fuel is a way out, or a dead end). */
function homeFromOutpost(state: GameState, world: World, o: Outpost): number {
  const { detail, body } = world.body(o.bodyId);
  const r = rates(state);
  const out = Math.max(0, detail.edgeAU - radius(bodyPosition(detail, body, state.time)));
  return surfaceBurnFuel(state, body) + r.perAU * out + r.perLy * distanceLy(world.galaxy, o.systemId, "intrepid");
}

/**
 * Where this ship can still refuel, cheapest first: the Intrepid, and every known outpost that will deal with the
 * captain, where they can afford the fuel to go on home. Outposts beyond one fold are left out.
 */
export function havens(state: GameState, world: World): Haven[] {
  const out: Haven[] = [{ kind: "intrepid", name: "the Intrepid", fuel: fuelToIntrepid(state, world) }];
  for (const o of knownOutposts(state, world)) {
    if (clanRefuses(state, o.clan)) continue;
    // A pirate's den may wave the ship off: only a haven for a captain it reliably clears.
    if (o.clan === "freebooters" && denClearanceChance(state) < 0.8) continue;
    const fuel = fuelToOutpost(state, world, o);
    if (fuel === null) continue;
    // A haven only if its fuel gets the ship home afterwards, and the captain can pay for that much.
    if (state.credits < outpostFuelPrice(state) * Math.min(effectiveStats(state).fuelCapacity, homeFromOutpost(state, world, o))) continue;
    out.push({ kind: "outpost", name: o.name, fuel, outpost: o });
  }
  return out.sort((a, b) => a.fuel - b.fuel);
}

/** The nearest place to refuel, by fuel. */
export function nearestHaven(state: GameState, world: World): Haven {
  return havens(state, world)[0] as Haven;
}

/** "Thule Station (Helm)" or "the Intrepid", for messages. */
export function havenLabel(h: Haven): string {
  return h.outpost ? `${h.name} (${CLAN_NAMES[h.outpost.clan]})` : h.name;
}
