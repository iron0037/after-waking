import { FLORA_BY_NAME } from "../data/catalog";
import { noticeFind } from "./covenant";
/** Save files are the GameState as JSON. The universe regenerates from the seed. */
import { dedupeContractIds, gasDeliveryReward } from "./contracts";
import { COMMODITY_IDS } from "../data/commodities";
import { ensureCrew } from "./crew";
import { LEGACY_PEOPLE } from "./settings";
import { specimensCollected } from "./ending";
import { SAVE_VERSION, type GameState } from "./state";
import { migrateLanguage } from "./aliens";
import { SPECIES } from "../data/aliens";
import { addCargo, type ShipState } from "./ship";
import { log } from "./state";
import type { RoverState } from "./state";
import type { CommodityId } from "../data/commodities";

/** What the boat gear cost before the merge (AW-376), for the refund. */
const OLD_BOAT_PRICES: Record<string, number> = { boat: 22_000, cryoFloats: 18_000, cryoFloats2: 26_000, acidLining: 20_000, boatCells: 8_000, boatMotors: 12_000 };
/** What the merged gear costs now: the amphibious conversion ("boat") and the sealed hull ("cryoFloats"). */
const NEW_PRICES: Record<string, number> = { boat: 12_000, cryoFloats: 10_000 };

/**
 * The survey boat became the amphibious rover (AW-376). A ship's boat gear turns into the conversion (the boat) and
 * the sealed hull (any exotic-sea kit), and the rest is refunded: what was paid, less what the merged gear costs now.
 * Returns the refund.
 */
function mergeBoatGear(ship: ShipState): number {
  const had = ship.upgrades.filter((id) => id in OLD_BOAT_PRICES);
  if (had.length === 0) return 0;
  const paid = had.reduce((sum, id) => sum + (OLD_BOAT_PRICES[id] ?? 0), 0);
  const keep: string[] = [];
  if (had.includes("boat")) keep.push("boat");
  if (keep.length && had.some((id) => id === "cryoFloats" || id === "cryoFloats2" || id === "acidLining")) keep.push("cryoFloats");
  ship.upgrades = [...ship.upgrades.filter((id) => !(id in OLD_BOAT_PRICES)), ...keep];
  const worth = keep.reduce((sum, id) => sum + (NEW_PRICES[id] ?? 0), 0);
  return Math.max(0, paid - worth);
}

/** Old saves may have the boat out on the water (AW-17): everything aboard comes into the ship, and the vehicles are stowed. */
function stowBoatVehicles(data: GameState): void {
  const loc = data.location as { kind: string; rover?: (RoverState & { vehicle?: string }) | null; parkedBoat?: RoverState; roverAboard?: RoverState };
  delete (data.ship as { boatEnergy?: number }).boatEnergy;
  if (loc.kind !== "surface") return;
  const boatOut = loc.rover?.vehicle === "boat" || loc.parkedBoat || loc.roverAboard;
  if (!boatOut) {
    if (loc.rover) delete loc.rover.vehicle;
    return;
  }
  for (const v of [loc.rover, loc.parkedBoat, loc.roverAboard]) {
    if (!v) continue;
    for (const [id, t] of Object.entries(v.cargo) as [CommodityId, number][]) addCargo(data.ship.cargo, id, t, Infinity);
    for (const [key, n] of Object.entries(v.specimens ?? {})) {
      data.ship.specimens ??= {};
      data.ship.specimens[key] = (data.ship.specimens[key] ?? 0) + n;
    }
  }
  loc.rover = null;
  delete loc.parkedBoat;
  delete loc.roverAboard;
}

export function serialize(state: GameState): string {
  return JSON.stringify(state);
}

export function deserialize(json: string): GameState {
  const data = JSON.parse(json) as GameState;
  if (typeof data !== "object" || data === null || typeof data.seed !== "number") {
    throw new Error("Not an After Waking save file.");
  }
  if (data.version !== SAVE_VERSION) {
    throw new Error(`Save version ${data.version} isn't supported (expected ${SAVE_VERSION}).`);
  }
  // Fields added after the first M1 builds.
  data.surveyedBodies ??= [];
  data.payrollOwed ??= 0;
  data.contracts ??= [];
  data.nextContractAt ??= data.time;
  // Two boards could hand out the same job id (AW-350).
  dedupeContractIds(data);
  data.catalogedSpecies ??= [];
  // Older saves kept the species bonus per world ("bodyId|species"); it's per species now.
  data.catalogedSpecies = [...new Set(data.catalogedSpecies.map((k) => k.split("|")[1] ?? k))];
  data.compendium ??= {};
  data.loan.prepaid ??= 0;
  // Methane jobs used to ask for 20-40 t, far beyond what probes bring back (AW-157).
  for (const c of data.contracts ?? []) {
    if (c.kind === "deliver" && c.commodity === "methane" && (c.tonnes ?? 0) > 6 && (c.status === "offered" || c.status === "active")) {
      c.tonnes = 6;
      c.title = c.title.replace(/\d+ t of/, "6 t of");
      c.reward = Math.max(c.reward, gasDeliveryReward("methane", 6));
    }
  }
  // The survey boat became the amphibious rover (AW-376).
  stowBoatVehicles(data);
  if (!data.amphibiousMerge) {
    const refund = [data.ship, ...(data.berthed ?? [])].reduce((sum, ship) => sum + mergeBoatGear(ship), 0);
    if (refund > 0) {
      data.credits += refund;
      log(data, "trade", `The Midshipmen took back the survey boat gear and fitted the rover for water instead (amphibious conversion, sealed hull where you had sea kits). Refunded ${refund.toLocaleString("en-US")} cr.`);
    }
    data.amphibiousMerge = true;
  }
  // Saves from before world generations existed were built by generation 1 (AW-145).
  data.worldGen ??= 1;
  // Floating life already in the racks confirms life on the giant it came from (playtest 15).
  for (const key of Object.keys(data.ship.specimens ?? {})) {
    const [bodyId, species] = key.split("|");
    if (!bodyId || !species || !FLORA_BY_NAME.get(species)?.floating) continue;
    data.giantLife ??= {};
    const seen = (data.giantLife[bodyId] ??= []);
    if (!seen.includes(species)) seen.push(species);
  }
  // The Covenant's dossier (AW-25): finds made before it existed still count as evidence.
  for (const key of Object.keys(data.compendium ?? {})) {
    const [kind, id] = key.split(":");
    if (kind && id) noticeFind(data, kind, id);
  }
  // The slower clock (AW-142): the Exchange note pays every 120 days at half the yearly rate.
  if ((data.clock ?? 1) < 2) {
    if (data.loan.intervalDays === 60) data.loan.intervalDays = 120;
    if (data.loan.annualRate === 0.06) data.loan.annualRate = 0.03;
    data.clock = 2;
  }
  // Careers from before the new-game settings play by the old rules (AW-205).
  data.settings ??= { ...LEGACY_PEOPLE };
  ensureCrew(data);
  // Field Refinery left with the refinery (AW-213): its point goes to Long Shifts, the perk in its place.
  for (const m of [...(data.crew ?? []), ...(data.recruits ?? [])]) m.perks = m.perks?.map((p) => (p === "field-refinery" ? "long-shifts" : p));
  // Pinpoint Landing was retired (AW-182): Hop Master moved up into its slot and Survey Pattern took Hop Master's. Its
  // point goes to Hop Master, or to Survey Pattern for a navigator who already has Hop Master, so the branch stays in order.
  for (const m of [data.captain, ...(data.crew ?? []), ...(data.recruits ?? [])]) {
    if (!m?.perks?.includes("pinpoint-landing")) continue;
    const to = m.perks.includes("hop-master") ? "survey-pattern" : "hop-master";
    m.perks = m.perks.map((p) => (p === "pinpoint-landing" ? to : p));
  }
  // Careers that ended before the specimen counter caught up (AW-204).
  if (data.ending) data.ending.report.specimens = Math.max(data.ending.report.specimens ?? 0, specimensCollected(data));
  // The Exchange's galleon is the Merchantman now (AW-232).
  for (const ship of [data.ship, ...(data.berthed ?? [])]) if ((ship.hull as string | undefined) === "galleon") ship.hull = "merchantman";
  // Goods added after a save was made start at normal prices.
  for (const id of COMMODITY_IDS) {
    data.market.mult[id] ??= 1;
    data.market.glut[id] ??= 0;
  }
  // The aliens' language (AW-327): topics already raised count as understood.
  if (data.aliens) migrateLanguage(data.aliens, SPECIES[data.aliens.species]);
  return data;
}
