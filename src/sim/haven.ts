/**
 * The nearest safe haven (AW-295): where a ship low on plicite can still get fuel. The Intrepid always counts (the
 * Exchange advances fuel on the note); an outpost counts if the captain knows of it, its clan will deal with them,
 * and they can buy a working amount of fuel there (credits, plus what it pays for the hold). The cost of each trip follows the real moves step
 * by step (ascent, flight to the edge, fold, flight in, descent), with a damaged drive's thirst on every burn and fold.
 */
import { CLAN_NAMES } from "../data/ship";
import { crewBonuses } from "./crew";
import { driveFuelMult } from "./combat";
import { bodyPosition } from "./bodies";
import { positionOf } from "./galaxy";
import { FOLD_FUEL_PER_T_LY, IN_SYSTEM_FUEL_PER_AU_PER_KT, shipPosition, surfaceBurnFuel } from "./actions";
import { denClearanceChance, knownOutposts, type Outpost } from "./outposts";
import { outpostBuyRate, outpostFuelPrice } from "./outpostservices";
import { sellPrice } from "./economy";
import type { CommodityId } from "../data/commodities";
import { effectiveStats } from "./perks";
import { landingAccess } from "./environment";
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

/** Fuel an outpost has to be able to sell the captain to count as a haven. */
export const HAVEN_FUEL_UNITS = 10;

/** What this outpost would pay for the hold. */
function holdValueAt(state: GameState, o: Outpost): number {
  const rate = outpostBuyRate(o);
  return (Object.entries(state.ship.cargo) as [CommodityId, number][]).reduce((sum, [id, t]) => sum + t * sellPrice(state.market, id) * rate, 0);
}

/**
 * Where this ship can still refuel, cheapest first: the Intrepid, and every known outpost that will deal with the
 * captain, where they can buy at least HAVEN_FUEL_UNITS of fuel. Outposts beyond one fold, and outposts on worlds
 * this ship can't land on (too hot, too heavy, AW-354), are left out.
 */
export function havens(state: GameState, world: World): Haven[] {
  const out: Haven[] = [{ kind: "intrepid", name: "the Intrepid", fuel: fuelToIntrepid(state, world) }];
  for (const o of knownOutposts(state, world)) {
    if (clanRefuses(state, o.clan)) continue;
    // A pirate's den may wave the ship off: only a haven for a captain it reliably clears.
    if (o.clan === "freebooters" && denClearanceChance(state) < 0.8) continue;
    // A pad the ship can't set down on is no haven (AW-354), unless the ship is already down on that world.
    const landed = state.location.kind === "surface" && state.location.bodyId === o.bodyId;
    if (!landed && !landingAccess(world.body(o.bodyId).body, effectiveStats(state).ratings).ok) continue;
    const fuel = fuelToOutpost(state, world, o);
    if (fuel === null) continue;
    // A haven if the captain can buy a working amount of fuel there (AW-305): with credits, plus what the outpost pays
    // for the hold if it buys cargo (a trading post, or a den's fence). Stranded at one, there's work and a fence.
    const hold = o.clan === "exchange" || o.clan === "freebooters" ? holdValueAt(state, o) : 0;
    if (state.credits + hold < outpostFuelPrice(state) * HAVEN_FUEL_UNITS) continue;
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
