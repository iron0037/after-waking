/**
 * The captain's ships (AW-103): buy a clan's hull, lay ships up at the Intrepid, and take command of
 * another. Only the ship you're flying is in use. Its fitted gear, fuel, probes and battle damage stay
 * with it; the rover, the boat and their gear, the hold and the specimen racks move with the captain.
 */
import { HULLS, HULLS_BY_ID, HULL_RESALE, HULL_STANDING, QUIRKS, SWAP_MINUTES, type Hull, type HullId } from "../data/hulls";
import { CLAN_NAMES, UPGRADES_BY_ID } from "../data/ship";
import { upgradePriceFor } from "./clan";
import { effectiveStats, shipSpecimenSlots } from "./perks";
import { changeRep, clanRefuses, TIER_INFO, tierOf, type RepTier } from "./reputation";
import { fail, ok, type Result } from "./result";
import { bondClan } from "./sentiment";
import { cargoTonnes, fitBlocker, hullOf, isVehicleGear, specimenCount, type ShipState } from "./ship";
import { advanceTime, log, withRng, type GameState } from "./state";
import { worldFor } from "./contracts";
import { outposts } from "./outposts";
import { currentOutpost } from "./outpostservices";
import { isOutlaw } from "./piracy";

const TIER_ORDER: RepTier[] = ["hostile", "cool", "neutral", "friendly", "trusted"];

/** Hulls the clans build (everything but the starter freighter). */
export function hullsForSale(): readonly Hull[] {
  return HULLS.filter((h) => h.vendor !== null);
}

/**
 * The hulls on sale where the captain is (AW-249): the clans' yards at the Intrepid, and the Corsair
 * only at a pirate's den, where she's a surprise.
 */
export function hullsSoldHere(state: GameState): readonly Hull[] {
  if (state.location.kind === "intrepid") return hullsForSale().filter((h) => h.id !== "corsair");
  if (currentOutpost(state, worldFor(state.seed, state.worldGen ?? 1))?.clan === "freebooters") return hullsForSale().filter((h) => h.id === "corsair");
  return [];
}

/** What a hull costs this captain: their own clan's discount and the builder's view of them. */
export function hullPrice(state: GameState, hull: Hull): number {
  return hull.vendor ? upgradePriceFor(state, hull.vendor, hull.price) : hull.price;
}

/** Why this captain can't buy this hull right now; empty if they can. */
export function hullBlockers(state: GameState, id: HullId): string[] {
  const hull = HULLS_BY_ID.get(id);
  if (!hull || !hull.vendor) return ["Nobody builds that hull new."];
  const out: string[] = [];
  // One ship of each class (AW-249).
  if ([state.ship, ...(state.berthed ?? [])].some((s) => (s.hull ?? "freighter") === id)) out.push(`You already own a ${hull.name}: one ship of each class.`);
  // The Corsair is sold only at a pirate's den (AW-23); every other hull at the Intrepid.
  if (hull.id === "corsair") {
    const world = worldFor(state.seed, state.worldGen ?? 1);
    if (!outposts(world).some((o) => o.clan === "freebooters")) out.push("There's no pirate's den in this Verge, so no Corsairs.");
    else if (currentOutpost(state, world)?.clan !== "freebooters") out.push("Sold only at a pirate's den.");
  } else if (state.location.kind !== "intrepid") out.push("Ships are bought at the Intrepid.");
  const tier = tierOf(state, hull.vendor);
  if (clanRefuses(state, hull.vendor)) out.push(`${CLAN_NAMES[hull.vendor]} won't deal with you.`);
  else if (TIER_ORDER.indexOf(tier) < TIER_ORDER.indexOf(HULL_STANDING))
    out.push(`${CLAN_NAMES[hull.vendor]} sells its ships to friends: you're ${TIER_INFO[tier].label.toLowerCase()} with them.`);
  const price = hullPrice(state, hull);
  if (state.credits < price) out.push(`Costs ${price.toLocaleString()} cr; you have ${Math.floor(state.credits).toLocaleString()}.`);
  return out;
}

/** Every ship the captain owns, the one in use first. */
export function fleet(state: GameState): ShipState[] {
  return [state.ship, ...(state.berthed ?? [])];
}

/** Names are short and unique within the fleet (AW-302). */
export const SHIP_NAME_MAX = 32;

/** Why a ship can't take this name (null if it can). `except` is the ship being renamed. */
export function shipNameProblem(state: GameState, name: string, except?: ShipState): string | null {
  const n = name.trim();
  if (!n) return "A ship needs a name.";
  if (n.length > SHIP_NAME_MAX) return `Keep it under ${SHIP_NAME_MAX} characters.`;
  if (fleet(state).some((s) => s !== except && s.name.toLowerCase() === n.toLowerCase())) return `You already have a ship called the ${n}.`;
  return null;
}

/** Rename a ship you own: the one in use (index null) or a berthed one. */
export function renameShip(state: GameState, index: number | null, name: string): Result<string> {
  const ship = index === null ? state.ship : state.berthed?.[index];
  if (!ship) return fail("No such ship.");
  const problem = shipNameProblem(state, name, ship);
  if (problem) return fail(problem);
  const was = ship.name;
  ship.name = name.trim();
  log(state, "info", `The ${was} is the ${ship.name} now. The crew painted her new name over the old.`);
  return ok(ship.name);
}

/** The name a new ship of this class would get unless the captain picks one. */
export function suggestedShipName(state: GameState, hull: Hull): string {
  return defaultName(state, hull);
}

function defaultName(state: GameState, hull: Hull): string {
  const used = new Set(fleet(state).map((s) => s.name));
  const free = hull.names.find((n) => !used.has(n));
  if (free) return free;
  let n = 2;
  while (used.has(`${hull.names[0]} ${n}`)) n++;
  return `${hull.names[0]} ${n}`;
}

/** Where the captain could take command of a berthed ship right now: the Intrepid, or the outpost they're at. */
function hereBerth(state: GameState): { id: string; den: boolean } | null {
  if (state.location.kind === "intrepid") return { id: "intrepid", den: false };
  const o = currentOutpost(state, worldFor(state.seed, state.worldGen ?? 1));
  return o ? { id: o.id, den: o.clan === "freebooters" } : null;
}

/** "the Intrepid", or the outpost's name, for where a berthed ship waits. */
export function berthName(state: GameState, ship: ShipState): string {
  if (!ship.berth) return "the Intrepid";
  return outposts(worldFor(state.seed, state.worldGen ?? 1)).find((o) => o.id === ship.berth)?.name ?? "a pirate's den";
}

/**
 * Is this berthed ship here to take command of (AW-297)? Ships wait where they were left: the Intrepid, or the den
 * that sold or keeps them. An outlaw, barred from the Intrepid, finds every ship of theirs waiting at any den: how they
 * got there is the Freebooters' business.
 */
export function berthedHere(state: GameState, ship: ShipState): boolean {
  const here = hereBerth(state);
  if (!here) return false;
  if (here.den && isOutlaw(state)) return true;
  return (ship.berth ?? "intrepid") === here.id;
}

/** Buy a new ship from its clan's yard. She's berthed where she was bought (the Intrepid, or the den), fueled. */
export function buyHull(state: GameState, id: HullId, name?: string): Result<ShipState> {
  const blockers = hullBlockers(state, id);
  if (blockers.length > 0) return fail(blockers[0]!);
  const named = name?.trim() ? shipNameProblem(state, name) : null;
  if (named) return fail(named);
  const hull = HULLS_BY_ID.get(id)!;
  const vendor = hull.vendor!;
  const price = hullPrice(state, hull);
  const ship: ShipState = { name: name?.trim() || defaultName(state, hull), hull: id, upgrades: [], fuel: 0, cargo: {} };
  // The Freebooters' ships come secondhand, with something left over from the last owner.
  if (id === "corsair") ship.quirk = withRng(state, (rng) => rng.pick(QUIRKS)).id;
  ship.fuel = effectiveFuelCap(state, ship);
  // A den's Corsair waits at the den (AW-297).
  const at = hereBerth(state);
  if (at && at.id !== "intrepid") ship.berth = at.id;
  state.credits -= price;
  state.berthed = [...(state.berthed ?? []), ship];
  state.shipsBought = (state.shipsBought ?? 0) + 1;
  changeRep(state, vendor, 5, `Bought a ${hull.name.toLowerCase()}`);
  bondClan(state, vendor, 4);
  log(
    state,
    "trade",
    state.location.kind === "intrepid"
      ? `Bought the ${ship.name}, a ${CLAN_NAMES[vendor]} ${hull.name.toLowerCase()}, for ${price.toLocaleString()} cr. She's berthed at the Intrepid with full tanks.`
      : `Bought the ${ship.name}, a ${CLAN_NAMES[vendor]} ${hull.name.toLowerCase()}, for ${price.toLocaleString()} cr. She's waiting at ${berthName(state, ship)}, tanks full: take command of her here.`,
  );
  return ok(ship);
}

/** The fuel tanks a ship would have under this crew. */
function effectiveFuelCap(state: GameState, ship: ShipState): number {
  return withShip(state, ship, () => effectiveStats(state).fuelCapacity);
}

/** Run `fn` as if `ship` were the one in use (for stats that depend on the crew). */
function withShip<T>(state: GameState, ship: ShipState, fn: () => T): T {
  const was = state.ship;
  state.ship = ship;
  try {
    return fn();
  } finally {
    state.ship = was;
  }
}

/** Why the captain can't move to the berthed ship at this index; empty if they can. */
export function commandBlockers(state: GameState, index: number): string[] {
  const target = state.berthed?.[index];
  if (!target) return ["No such ship."];
  const out: string[] = [];
  if (!berthedHere(state, target)) out.push(`The ${target.name} is berthed at ${berthName(state, target)}.`);
  if ((state.yard ?? []).some((j) => j.kind === "install" || j.kind === "repair")) out.push("Wait for the yard to finish its work on this ship.");
  const moved = withShip(state, target, () => ({ hold: effectiveStats(state).cargoCapacityT, racks: shipSpecimenSlots(state) }));
  const hold = cargoTonnes(state.ship.cargo);
  if (hold > moved.hold + 1e-6) out.push(`The ${target.name} holds ${Math.floor(moved.hold)} t; sell or unload down from ${Math.ceil(hold)} t first.`);
  const racks = specimenCount(state.ship.specimens);
  if (racks > moved.racks) out.push(`The ${target.name} has ${moved.racks} specimen racks; you're carrying ${racks}.`);
  return out;
}

/**
 * Take command of a berthed ship. The crew, the rover and the boat (with their gear and charge), the
 * hold and the specimens come across; the old ship is berthed with its own fittings, fuel and probes.
 */
export function commandShip(state: GameState, index: number): Result<ShipState> {
  const blockers = commandBlockers(state, index);
  if (blockers.length > 0) return fail(blockers[0]!);
  const berthed = [...(state.berthed ?? [])];
  const next = berthed[index]!;
  const prev = state.ship;
  // The rover's and the boat's gear moves across (AW-268: drills too). What the new hull can't take
  // (the Bulker-only core drill) stays aboard the old ship, and so does a spare the new one already has.
  const nextHull = hullOf(next);
  const moving = prev.upgrades.filter((id) => isVehicleGear(id) && !next.upgrades.includes(id) && fitBlocker(nextHull, id) === null);
  const leftBehind = prev.upgrades.filter((id) => isVehicleGear(id) && !moving.includes(id) && !next.upgrades.includes(id));
  next.upgrades = [...next.upgrades, ...moving];
  prev.upgrades = prev.upgrades.filter((id) => !moving.includes(id));
  const vehicles = [...moving, ...next.upgrades.filter((id) => isVehicleGear(id) && !moving.includes(id))];
  next.cargo = prev.cargo;
  prev.cargo = {};
  if (prev.specimens) next.specimens = prev.specimens;
  delete prev.specimens;
  for (const key of ["roverEnergy", "boatEnergy", "roverWrecked"] as const) {
    if (prev[key] !== undefined) (next as unknown as Record<string, unknown>)[key] = prev[key];
    else delete next[key];
    delete prev[key];
  }
  // The fold drive's refit belongs to the ship (AW-244): the old one keeps hers, and the new one
  // brings her own, so a ship fresh from the yard can fold straight away.
  if (state.foldReadyAt > state.time) prev.foldReadyAt = state.foldReadyAt;
  else delete prev.foldReadyAt;
  state.foldReadyAt = next.foldReadyAt ?? 0;
  delete next.foldReadyAt;
  // The old ship waits where the swap happened: the Intrepid, or this den.
  const at = hereBerth(state);
  if (at && at.id !== "intrepid") prev.berth = at.id;
  else delete prev.berth;
  delete next.berth;
  berthed.splice(index, 1, prev);
  state.berthed = berthed;
  state.ship = next;
  advanceTime(state, SWAP_MINUTES);
  log(state, "trade", `Moved the crew, the rover${vehicles.includes("boat") ? " and the boat" : ""} across to the ${next.name}. The ${prev.name} is berthed at ${berthName(state, prev)}.`);
  for (const id of leftBehind) {
    log(state, "trade", `The ${UPGRADES_BY_ID.get(id)?.name ?? id} stays aboard the ${prev.name}: ${fitBlocker(nextHull, id) ?? "it won't fit"}`);
  }
  return ok(next);
}

/** What the yard pays for a laid-up ship: half its hull and fitted gear. */
export function resaleValue(ship: ShipState): number {
  const gear = ship.upgrades.filter((id) => !isVehicleGear(id)).reduce((sum, id) => sum + (UPGRADES_BY_ID.get(id)?.price ?? 0), 0);
  return Math.round(((hullOf(ship).price + gear) * HULL_RESALE) / 100) * 100;
}

/** Sell a berthed ship back to the yards. */
export function sellShip(state: GameState, index: number): Result<number> {
  const ship = state.berthed?.[index];
  if (!ship) return fail("No such ship.");
  if (!berthedHere(state, ship)) return fail(`The ${ship.name} is berthed at ${berthName(state, ship)}: sell her there.`);
  const value = resaleValue(ship);
  state.credits += value;
  state.berthed = (state.berthed ?? []).filter((_, i) => i !== index);
  log(state, "trade", `Sold the ${ship.name} for ${value.toLocaleString()} cr.`);
  return ok(value);
}

/** Pirate colors (the corsair): Helm marks it each time you dock. */
export const PIRATE_COLORS_REP = -1.5;

export function fleetOnDocked(state: GameState): void {
  if ((state.ship.hull ?? "freighter") === "corsair") changeRep(state, "helm", PIRATE_COLORS_REP, "Docked under pirate colors", false);
}
