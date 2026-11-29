/**
 * A pirate's den as an outlaw's home port (AW-297): a fence for the hold, a black market for gear, a hiring hall
 * for people who don't ask questions, and a yard that patches battle damage. The Intrepid's services, for the
 * captain it won't let dock, at the dens' prices.
 */
import { CLAN_NAMES, UPGRADES, type Upgrade } from "../data/ship";
import { repairQuote } from "./combat";
import { awardXp, raiderRecruit, type Recruit } from "./crew";
import { specimenHolds, specimenUnitPrice } from "./actions";
import type { Outpost } from "./outposts";
import { currentOutpost } from "./outpostservices";
import { clanRefuses } from "./reputation";
import { fail, ok, type Result } from "./result";
import { rngFor } from "./rng";
import { advanceTime, log, settlePayroll, type GameState } from "./state";
import { DAY } from "./units";
import type { World } from "./world";

/** The fence pays this share of the Intrepid's price: hot goods, no questions. */
export const FENCE_RATE = 0.8;
/** The black market's markup on another clan's gear (the Freebooters' own sells at their price). */
export const BLACK_MARKET_MARKUP = 1.4;
/** The den's yard charges this much over the Intrepid's for battle damage, and does it while you wait. */
export const DEN_REPAIR_MARKUP = 1.5;
/** People in a den's hiring hall at a time; the pool turns over each month. */
export const DEN_RECRUITS = 4;
const DEN_POOL_DAYS = 30;

/** The den the ship is landed at, or null. */
export function denHere(state: GameState, world: World): Outpost | null {
  const o = currentOutpost(state, world);
  return o?.clan === "freebooters" ? o : null;
}

/**
 * The black market's stock: rover gear and ship weapons and armor from every clan's yards, by routes nobody asks
 * about, and the Freebooters' own heavy gear. No probes: those are too closely watched.
 */
export function blackMarketGear(): Upgrade[] {
  return UPGRADES.filter((u) => !u.retired && (u.vendor === "freebooters" || u.category === "rover" || u.category === "combat")).sort((a, b) => a.price - b.price);
}

export function blackMarketPrice(u: Upgrade): number {
  return Math.round((u.price * (u.vendor === "freebooters" ? 1 : BLACK_MARKET_MARKUP)) / 100) * 100;
}

// --- specimens ------------------------------------------------------------------------------------

/** The fence pays this share of the Lyceum's price for a live specimen (AW-308). */
export const FENCE_SPECIMEN_RATE = 0.6;

/**
 * What the fence would pay for specimens, by the same rules as the Lyceum's desk: never a contract's samples, and
 * tracked research holds stay aboard unless these racks are named. No first-specimen bonus.
 */
export function fenceSpecimenQuote(state: GameState, keys?: readonly string[]): { total: number; count: number } {
  const holds = specimenHolds(state);
  let total = 0;
  let count = 0;
  for (const [key, have] of Object.entries(state.ship.specimens ?? {})) {
    if (keys && !keys.includes(key)) continue;
    const hold = holds.get(key);
    if (hold?.contract) continue;
    const n = have - (keys ? 0 : (hold?.research ?? 0));
    if (n <= 0) continue;
    total += Math.round(n * specimenUnitPrice(state, key) * FENCE_SPECIMEN_RATE);
    count += n;
  }
  return { total, count };
}

/**
 * Sell specimens at a den's fence (AW-308). The den's buyers pass the specimens on to the Lyceum by routes nobody
 * asks about, so each species is cataloged (it counts toward research), but the Lyceum's first-specimen bonus is
 * never paid for it.
 */
export function fenceSpecimens(state: GameState, world: World, keys?: readonly string[]): Result<number> {
  const o = denHere(state, world);
  if (!o) return fail("Only a den's fence buys specimens out here.");
  if (clanRefuses(state, o.clan)) return fail(`${CLAN_NAMES[o.clan]} won't deal with you.`);
  const holds = specimenHolds(state);
  const specimens = state.ship.specimens ?? {};
  let total = 0;
  let sold = 0;
  for (const [key, have] of Object.entries(specimens)) {
    if (keys && !keys.includes(key)) continue;
    const hold = holds.get(key);
    if (hold?.contract) continue;
    const n = have - (keys ? 0 : (hold?.research ?? 0));
    if (n <= 0) continue;
    const species = key.split("|")[1] ?? key;
    if (!state.catalogedSpecies.includes(species)) state.catalogedSpecies.push(species);
    total += Math.round(n * specimenUnitPrice(state, key) * FENCE_SPECIMEN_RATE);
    awardXp(state, "medical", n);
    sold += n;
    if (have - n <= 0) delete specimens[key];
    else specimens[key] = have - n;
  }
  if (sold === 0) return fail("No specimens to sell (samples kept for contracts and tracked research stay aboard).");
  state.credits += total;
  state.stats.earned += total;
  settlePayroll(state);
  log(state, "trade", `${o.name}'s fence took ${sold} specimen${sold === 1 ? "" : "s"} for ${total.toLocaleString()} cr. They'll reach the Lyceum by some back door.`);
  return ok(total);
}

// --- the hiring hall ------------------------------------------------------------------------------

/** This month's people looking for a berth at a den: Freebooters of some experience. Those already signed are gone. */
export function denRecruits(state: GameState, o: Outpost): Recruit[] {
  const pool = Math.floor(state.time / (DEN_POOL_DAYS * DAY));
  const rng = rngFor(state.seed, "den-hall", o.id, pool);
  const hired = new Set(state.denHired ?? []);
  // People sprung from a Helm station (AW-297) wait at any den for a year, grateful: half the usual fee.
  const guests = (state.denGuests ?? []).filter((r) => !hired.has(r.id) && state.time < (r.keepUntil ?? Infinity));
  return [...guests, ...Array.from({ length: DEN_RECRUITS }, (_, i) => {
    const r = raiderRecruit(rng, `den-${o.id}-${pool}-${i}`, state.time);
    // Not grateful captives: the usual signing fee, and nobody waits a year for you.
    const { formerRaider: _f, keepUntil: _k, ...rest } = r;
    return { ...rest, fee: r.fee * 2 };
  }).filter((r) => !hired.has(r.id))];
}

/** When a den's hall next turns over. */
export function denPoolTurnsAt(state: GameState): number {
  return (Math.floor(state.time / (DEN_POOL_DAYS * DAY)) + 1) * DEN_POOL_DAYS * DAY;
}

// --- the den's yard -------------------------------------------------------------------------------

export function denRepairQuote(state: GameState): { cost: number; days: number } | null {
  const q = repairQuote(state);
  return q ? { cost: Math.round((q.cost * DEN_REPAIR_MARKUP) / 10) * 10, days: q.days } : null;
}

/** Patch the battle damage at the den: paid up front, done while you wait. */
export function repairAtDen(state: GameState, world: World): Result<{ cost: number; days: number }> {
  const o = denHere(state, world);
  if (!o) return fail("Only a pirate's den patches ships out here.");
  if (clanRefuses(state, o.clan)) return fail(`${CLAN_NAMES[o.clan]} won't deal with you.`);
  const q = denRepairQuote(state);
  if (!q) return fail("Nothing to repair.");
  if (state.credits < q.cost) return fail(`Repairs cost ${q.cost.toLocaleString()} cr.`);
  state.credits -= q.cost;
  advanceTime(state, q.days * DAY);
  state.ship.damage = undefined;
  state.ship.roverWrecked = undefined;
  log(state, "trade", `${o.name}'s yard patched the ship in ${q.days} day${q.days === 1 ? "" : "s"} for ${q.cost.toLocaleString()} cr. Not pretty, but she's whole.`);
  return ok(q);
}
