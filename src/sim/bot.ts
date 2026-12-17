import { hexDistance } from "./hex";
import type { ClanId } from "../data/ship";
/**
 * A headless captain that plays the core loop: fold out, prospect, drill, haul, fold home,
 * sell, upgrade. Used by tests to prove the loop works end to end, and by balance sims to
 * measure how fast money and time flow.
 */
import { COMMODITIES, type CommodityId } from "../data/commodities";
import { UPGRADES_BY_ID } from "../data/ship";
import {
  buyFuel,
  buyFuelOnCredit,
  callTow,
  buyUpgrade,
  landingBlockers,
  deployRover,
  drill,
  drillRate,
  flyTo,
  type FlightTarget,
  fold,
  foldPlan,
  knowledge,
  land,
  launch,
  moveRoverTo,
  prospect,
  remainingTonnes,
  roverMobility,
  routeEnergy,
  scanBody,
  sellAll,
  shipTile,
  orbitalSensorTier,
  regionReading,
  surveyBody,
  stowRover,
  recallRover,
  wait,
  relocateShip,
  hopFuelTo,
  callForRescue,
  departureReadyAt,
  isWaitBlocker,
  rescueQuote,
  type Result,
} from "./actions";
import type { Body } from "./bodies";
import { answerContact, answerHail, autoStep, drivesDead, repairQuote, repairShip } from "./combat";

import type { Deposit } from "./surface";
import { landingAccess } from "./environment";
import { findPath } from "./pathfinding";
import { Rng } from "./rng";
import { ok } from "./result";
import { OFFICER_STATIONS } from "../data/crew";
import type { PeopleSettings, UniverseSettings } from "./settings";
import { hireRecruit, levelForXp, officerAt, signingFee } from "./crew";
import { autoSpendCrew, effectiveStats } from "./perks";
import { cargoTonnes } from "./ship";
import { HULLS_BY_ID, type HullId } from "../data/hulls";
import { buyHull, commandShip, hullBlockers, hullPrice, sellShip } from "./fleet";
import { newGame, type GameState } from "./state";
import { frontierTonnage, REGION_SIZE, regionKey, scoutedShare } from "./surface";
import { DAY } from "./units";
import { completeContract, contractProgress, type Contract } from "./contracts";
import { autoExplore, autoExploreBlockers } from "./autoexplore";
import { workDeposit } from "./automation";
import { boatDock, launchBoat } from "./boat";
import { boatMobility, hasBoat } from "./vehicles";
import { SEA_ID_BASE, Terrain } from "./surface";
import { SEAS } from "../data/seas";
import { World } from "./world";

export interface BotReport {
  state: GameState;
  tripsCompleted: number;
  /** Unexpected action failures: these indicate bugs or dead ends in the loop. */
  errors: string[];
  /** Raiders who hailed on the way home (the bot pays them). */
  raids: number;
  /** The trip at whose refit the bot moved into its new hull, if it did. */
  hullBoughtAt?: number;
  tripSummaries: {
    system: string;
    days: number;
    tonnes: number;
    revenue: number;
    net: number;
    /** After the trip. */
    credits: number;
    loan: number;
    crewLevel: number;
    rescues: number;
    /** Officers who have left so far, and the crew's average happiness and loyalty after the trip. */
    quits: number;
    happiness: number;
    loyalty: number;
  }[];
}

export interface BotOptions {
  /** Fly a detailed orbital survey of each world before landing. */
  survey?: boolean;
  /** Upgrades to buy, in order, whenever there's a comfortable cushion. Empty = never upgrade. */
  upgrades?: readonly string[];
  /** Keep at least this many credits after buying an upgrade. */
  reserve?: number;
  /** Play like a new captain: picks systems at random, takes the chart's default region, never surveys, calls for rescue when stranded. */
  novice?: boolean;
  /** Share of each sale paid to the crew as bonuses (0–0.2). */
  crewShare?: number;
  /** The captain's clan (for comparing clan perks in the career report). */
  clan?: ClanId;
  /** Reshuffle the luck without changing any rules: a control for how noisy a comparison is. */
  rngSalt?: number;
  /** New-game settings to play under (AW-205); Normal if left out. */
  universe?: UniverseSettings;
  people?: Partial<PeopleSettings>;
  /** Buy this clan's hull once it's affordable, move across and sell the old ship (AW-103). */
  hull?: HullId;
}

export const DEFAULT_UPGRADES = ["deepDrill", "roverSled", "expandedHold", "roverCells", "surveyArray", "auxTanks", "landingStruts"];

export function runBot(seed: number, trips: number, options: BotOptions = {}): BotReport {
  const { survey = true, upgrades = DEFAULT_UPGRADES, reserve = 12_000, novice = false, crewShare = 0 } = options;
  let rescues = 0;
  let raids = 0;
  let hullBoughtAt: number | undefined;
  const state = newGame({ seed, ...(options.clan ? { clan: options.clan } : {}), universe: options.universe, people: options.people as PeopleSettings | undefined });
  const world = new World(state.seed);
  const salt = options.rngSalt ?? 0;
  if (salt) state.rngState = (state.rngState ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
  const rng = new Rng((seed ^ 0xb07 ^ Math.imul(salt, 0x85ebca6b)) >>> 0);
  const errors: string[] = [];
  const tripSummaries: BotReport["tripSummaries"] = [];

  const must = <T>(label: string, r: Result<T>): T | null => {
    if (!r.ok) {
      errors.push(`${label}: ${r.reason}`);
      return null;
    }
    return r.value;
  };

  let tripsCompleted = 0;
  for (let trip = 0; trip < trips && errors.length < 20; trip++) {
    // Refit at the Intrepid. Upgrades are investments, so they're outside the trip's profit.
    if (options.hull && (state.ship.hull ?? "freighter") !== options.hull) {
      const hull = HULLS_BY_ID.get(options.hull);
      if (hull && state.credits - hullPrice(state, hull) > reserve && hullBlockers(state, options.hull).length === 0) {
        const bought = buyHull(state, options.hull);
        if (bought.ok && commandShip(state, (state.berthed ?? []).length - 1).ok) {
          sellShip(state, (state.berthed ?? []).length - 1);
          hullBoughtAt = trip;
        }
      }
    }
    // Battle damage (a strip-fleet defeat leaves the drives dead): the yard fixes it before anything else.
    if (repairQuote(state) && repairShip(state).ok && state.time < departureReadyAt(state)) wait(state, departureReadyAt(state) - state.time);
    for (const id of upgrades) {
      const upgrade = UPGRADES_BY_ID.get(id);
      if (upgrade && !state.ship.upgrades.includes(id) && state.credits - upgrade.price > reserve) buyUpgrade(state, id);
    }
    const start = state.time;
    const creditsBefore = state.credits;
    const loanPaidBefore = state.stats.loanPaid ?? 0;
    // Fill any empty post from the hiring hall (cheapest recruit for it).
    state.crewShare = crewShare;
    for (const station of OFFICER_STATIONS) {
      if (officerAt(state, station)) continue;
      const pick = (state.recruits ?? []).filter((r) => r.station === station).sort((a, b) => signingFee(state, a) - signingFee(state, b))[0];
      if (pick && state.credits > signingFee(state, pick)) hireRecruit(state, pick.id);
    }
    buyFuel(state, 999);
    if (state.ship.fuel < effectiveStats(state).fuelCapacity * 0.6) buyFuelOnCredit(state, 999);
    // The bot's crew spend their perk points the way recruits do.
    autoSpendCrew(state, rng);

    // The survey Helm asked for in return for its help (AW-220): any captain who took the help flies it.
    const ask = helmAsk(state);
    const askSystem = ask ? (ask.surveyBodyIds?.[0]?.split(".")[0] ?? null) : null;
    const askReachable = askSystem !== null && reachable(state, world, askSystem);
    const target = askReachable ? askSystem : chooseSystem(state, world, novice ? rng : null);
    if (!target) {
      errors.push(`trip ${trip}: no reachable system with landable worlds`);
      break;
    }
    if (state.time < departureReadyAt(state)) wait(state, departureReadyAt(state) - state.time);
    if (must("fold out", fold(state, world, target)) === null) break;
    // A strip-fleet scout waiting at the far end (AW-315): pay it if there's anything aboard, else fight it out.
    // Beaten, the ship is towed home and the trip is lost.
    if (state.encounter && !settleStripFleet(state, world)) break;
    if (state.location.kind === "intrepid") continue;

    const tonnesBefore = state.stats.tonnesMined;
    if (askReachable && ask) {
      for (const id of ask.surveyBodyIds ?? []) {
        if (state.surveyedBodies.includes(id)) continue;
        if (must(`fly to survey ${id}`, flyPaying(state, world, { bodyId: id })) === null) break;
        must(`scan ${id}`, scanBody(state, world));
        must(`survey ${id}`, surveyBody(state, world));
      }
    }
    mineSystem(state, world, target, rng, must, survey, novice);

    // Stranded (it happens to new captains): call the Exchange for a tender.
    if (rescueQuote(state, world) && callForRescue(state, world).ok) rescues++;
    if (must("fly to edge", flyPaying(state, world, { edge: true })) === null) break;
    if (state.time < state.foldReadyAt) wait(state, state.foldReadyAt - state.time);
    // Combat v1: a raider may hail as the drive spools up. The bot pays and goes (the honest
    // freighter's choice), so the career report measures what piracy costs.
    let home = fold(state, world, "intrepid");
    if (!home.ok && state.encounter) {
      raids++;
      answerHail(state, "pay");
      home = fold(state, world, "intrepid");
    }
    if (must("fold home", home) === null) break;

    const sold = sellAll(state);
    // Hand in any contract that's ready (the Helm survey above, mostly).
    for (const c of state.contracts.filter((k) => k.status === "active")) if (contractProgress(state, c).ready) completeContract(state, c.id);
    tripsCompleted++;
    tripSummaries.push({
      system: world.system(target).system.name,
      days: Math.round((state.time - start) / DAY),
      tonnes: Math.round(state.stats.tonnesMined - tonnesBefore),
      revenue: sold.ok ? sold.value : 0,
      // Fuel bought before departure is a trip cost; fuel left in the tanks carries over.
      net: state.credits - creditsBefore + ((state.stats.loanPaid ?? 0) - loanPaidBefore),
      credits: state.credits,
      loan: state.loan.balance,
      crewLevel: (state.crew ?? []).reduce((s, m) => s + levelForXp(m.xp), 0) / Math.max(1, (state.crew ?? []).length),
      rescues,
      quits: state.journal.filter((j) => j.text.includes("left the ship")).length,
      happiness: avgOf(state.crew ?? [], (m) => m.happiness ?? 0),
      loyalty: avgOf(state.crew ?? [], (m) => m.loyalty ?? 0),
    });
  }

  raids += state.journal.filter((j) => j.text.startsWith("Raider contact")).length;
  return { state, tripsCompleted, errors, tripSummaries, raids, hullBoughtAt };
}

/** Helm's survey obligation still to fly, if any. */
function helmAsk(state: GameState): Contract | undefined {
  return state.contracts.find((c) => c.obligation && c.status === "active" && c.kind === "survey");
}

/** Can the ship fold there and back on the fuel aboard? */
function reachable(state: GameState, world: World, systemId: string): boolean {
  const out = foldPlan(state, world, systemId);
  return out.blockers.filter((b) => !isWaitBlocker(b)).length === 0 && out.fuel * 2 + 4 <= state.ship.fuel;
}

function avgOf<T>(xs: readonly T[], f: (x: T) => number): number {
  return xs.length ? xs.reduce((s, x) => s + f(x), 0) / xs.length : 0;
}

function visitsTo(state: GameState, systemId: string): number {
  return Object.entries(state.regions)
    .filter(([key]) => key.startsWith(`${systemId}.`))
    .reduce((sum, [, k]) => sum + k.visits, 0);
}

function landable(state: GameState, body: Body): boolean {
  return landingAccess(body, effectiveStats(state).ratings).ok && Object.keys(body.resources).length > 0 && body.regions > 0;
}

function bodyScore(state: GameState, body: Body): number {
  const land = (Object.entries(body.resources) as [CommodityId, number][]).reduce(
    (sum, [id, a]) => sum + a * Math.sqrt(COMMODITIES[id].basePrice),
    0,
  );
  // A captain with a boat also counts the seabed (seams there draw on the same resources): water worlds rank higher.
  return land * (1 + (hasBoat(state) ? seaShare(body) : 0));
}

/** The share of a world under open water the boat can sail (exotic seas need kit the bot doesn't buy). */
function seaShare(body: Body): number {
  if (body.sea) return 0;
  if (body.kind === "ocean") return 0.75;
  if (body.kind === "terrestrial") return body.waterShare ?? 0.3;
  return 0;
}

/** Best system we can reach and still fold home from. */
function chooseSystem(state: GameState, world: World, randomly: Rng | null = null): string | null {
  let best: string | null = null;
  let bestScore = 0;
  const options: string[] = [];
  for (const sys of world.galaxy.systems) {
    const out = foldPlan(state, world, sys.id);
    const blockers = out.blockers.filter((b) => !isWaitBlocker(b));
    if (blockers.length > 0) continue;
    if (out.fuel * 2 + 4 > state.ship.fuel) continue; // round trip plus margin
    const bodies = world.system(sys.id).bodies.filter((b) => landable(state, b));
    if (bodies.length === 0) continue;
    const priorVisits = visitsTo(state, sys.id);
    // Like a player reading the star map's estimates: picked-over home stars are worth less, the frontier more.
    const first = bodies[0] as Body;
    const seams = frontierTonnage(state.seed, first) * (1 - scoutedShare(state.seed, first));
    const score = (bodies.reduce((s, b) => s + bodyScore(state, b), 0) * seams) / (1 + out.ly * 0.1) / (1 + priorVisits * 0.6);
    options.push(sys.id);
    if (score > bestScore) {
      bestScore = score;
      best = sys.id;
    }
  }
  if (randomly && options.length > 0) return randomly.pick(options);
  return best;
}

function mineSystem(
  state: GameState,
  world: World,
  systemId: string,
  rng: Rng,
  must: <T>(label: string, r: Result<T>) => T | null,
  survey: boolean,
  novice = false,
): void {
  const detail = world.system(systemId);
  const stats = () => effectiveStats(state);
  const holdFull = () => cargoTonnes(state.ship.cargo) >= stats().cargoCapacityT * 0.85;
  const arrived = state.time;
  const bodyVisits = (b: Body) =>
    Object.entries(state.regions).filter(([key]) => key.startsWith(`${b.id}#`)).reduce((s, [, k]) => s + k.visits, 0);
  const targets = detail.bodies
    .filter((b) => landable(state, b))
    .sort((a, b) => bodyScore(state, b) / (1 + bodyVisits(b) / b.regions) - bodyScore(state, a) / (1 + bodyVisits(a) / a.regions))
    .slice(0, 3);

  for (const body of targets) {
    if (holdFull() || state.time - arrived > 120 * DAY) return;
    if (must(`fly to ${body.name}`, flyPaying(state, world, { bodyId: body.id })) === null) return;
    must(`scan ${body.name}`, scanBody(state, world));
    if (survey && !novice && !state.surveyedBodies.includes(body.id)) must(`survey ${body.name}`, surveyBody(state, world));

    const regionCount = Math.min(body.regions, 12);
    // Fresh ground first: a region we've already worked is worth a fraction of its signal.
    const regionValue = (r: number) =>
      regionReading(state, body, r, orbitalSensorTier(state, body.id), stats().drillMaxDepthM) /
      (1 + 3 * (state.regions[regionKey(body.id, r)]?.visits ?? 0));
    // Ocean worlds (AW-17): only regions with an island to set down on.
    const dry = (r: number) => !landingBlockers(state, world, r).some((b) => b.startsWith("No dry land"));
    const regions = Array.from({ length: regionCount }, (_, i) => i)
      .filter(dry)
      .sort((a, b) => regionValue(b) - regionValue(a));
    // A new captain takes the region the chart pre-selects (strongest signal at their sensor tier), so no shuffle.
    for (const region of regions.slice(0, 2)) {
      if (holdFull()) break;
      if (must(`land on ${body.name}`, land(state, world, region)) === null) break;
      workRegion(state, world, body, region, rng, must);
      // A captain with a boat works the seabed too, before lifting off (the career report's boat study).
      if (hasBoat(state) && !holdFull()) workSea(state, world, body, region, rng, must);
      if (must(`launch from ${body.name}`, launch(state, world)) === null) return;
    }
  }
}

function workRegion(
  state: GameState,
  world: World,
  body: Body,
  region: number,
  rng: Rng,
  must: <T>(label: string, r: Result<T>) => T | null,
): void {
  const surface = world.surface(body.id);
  const origin = surface.origin(region);
  const know = knowledge(state, body.id, region);
  // Re-read each step: an injury can take an officer (and their perks) off duty mid-landing (AW-214).
  let stats = effectiveStats(state);
  const holdRoom = () => stats.cargoCapacityT - cargoTonnes(state.ship.cargo);
  let explores = 0;
  let swept = false;

  must("deploy rover", deployRover(state, world));
  for (let guard = 0; guard < 60; guard++) {
    const loc = state.location;
    if (loc.kind !== "surface" || !loc.rover) return;
    const rover = loc.rover;
    stats = effectiveStats(state);
    // Wrecked by a creature mid-job (AW-216): recover it and carry on.
    if (rover.disabled) {
      if (!returnAndUnload(state, world, must)) return;
      must("redeploy rover", deployRover(state, world));
      continue;
    }
    if (holdRoom() - cargoTonnes(rover.cargo) <= 1) break;

    // Rank by credits per hour of work: drilling time at this grade plus the drive there.
    const valuePerHour = (d: Deposit, steps: number) => {
      const rate = drillRate(state, d);
      const tonnes = Math.min(remainingTonnes(know, d), stats.roverCargoT);
      return (COMMODITIES[d.commodity].basePrice * tonnes) / (tonnes / rate + steps * 0.3 + 4);
    };
    const candidates = surface
      .deposits(region)
      .filter((d) => know.discovered.includes(d.id) && remainingTonnes(know, d) > 0.5 && d.depthM <= stats.drillMaxDepthM)
      .map((d) => ({ d, path: findPath(surface, rover, d, roverMobility(state)) }))
      .filter((c) => c.path !== null)
      .map((c) => ({ ...c, score: valuePerHour(c.d, c.path!.length) }))
      // Not worth the crew's wages (about 12 cr/h for six on shift, after AW-142) unless the bed is nearly full anyway.
      .filter((c) => c.score >= 30 || cargoTonnes(rover.cargo) > stats.roverCargoT * 0.7)
      .sort((a, b) => b.score - a.score);

    const homeCost = (from: { x: number; y: number }) =>
      routeEnergy(state, findPath(surface, from, shipTile(state, world), roverMobility(state)));

    const next = candidates[0];
    if (next) {
      const go = routeEnergy(state, next.path);
      if (rover.energy - go - homeCost(next.d) < 20 || cargoTonnes(rover.cargo) >= stats.roverCargoT - 0.5) {
        if (!returnAndUnload(state, world, must)) return;
        must("redeploy rover", deployRover(state, world));
        continue;
      }
      const drove = must("drive to deposit", moveRoverTo(state, world, next.d.x, next.d.y));
      // A creature fight that ended badly (AW-216): head home, regroup, carry on.
      if (!drove || drove.stopped) {
        if (!returnAndUnload(state, world, must)) return;
        must("redeploy rover", deployRover(state, world));
        continue;
      }
      must("prospect", prospect(state, world, next.d.key));
      // A fight while taking cores can push the rover off the seam.
      if (hexDistance(rover, next.d) > 1 || rover.disabled) continue;
      const budget = (rover.energy - homeCost(rover) - 15) / 1.5;
      if (budget > 0.5) must("drill", drill(state, world, next.d.key, budget));
      continue;
    }

    // Nothing worth drilling in sight: sweep the region the way a captain would, with Auto-explore (AW-220).
    if (!swept) {
      swept = true;
      if (autoExploreBlockers(state, world).length === 0) {
        const r = autoExplore(state, world);
        if (r.ok) continue;
      }
    }
    if (explores >= 8) break;
    explores++;
    // Explore within the landing region (its deposits are the ones the bot ranks).
    const tx = origin.x + clampTo(rover.x - origin.x + rng.int(-12, 12), REGION_SIZE);
    const ty = origin.y + clampTo(rover.y - origin.y + rng.int(-12, 12), REGION_SIZE);
    const path = findPath(surface, rover, { x: tx, y: ty }, roverMobility(state));
    if (!path) continue;
    const go = routeEnergy(state, path);
    if (rover.energy - go - homeCost({ x: tx, y: ty }) < 15) {
      if (!returnAndUnload(state, world, must)) return;
      must("redeploy rover", deployRover(state, world));
      continue;
    }
    const went = must("explore", moveRoverTo(state, world, tx, ty));
    if (went?.stopped) {
      if (!returnAndUnload(state, world, must)) return;
      must("redeploy rover", deployRover(state, world));
    }
  }
  returnAndUnload(state, world, must);
}

/**
 * The boat's turn in a region: hop the ship to a shore if it isn't on one (fuel allowing), sail out to sweep the water
 * for seabed deposits, then have the crew work the best ones (the same Work routine a player uses).
 */
function workSea(state: GameState, world: World, body: Body, region: number, rng: Rng, must: <T>(label: string, r: Result<T>) => T | null): void {
  const surface = world.surface(body.id);
  const origin = surface.origin(region);
  const stats = () => effectiveStats(state);
  const holdRoom = () => stats().cargoCapacityT - cargoTonnes(state.ship.cargo);
  if (holdRoom() < 5) return;
  // Exotic seas need kit (cryo floats, an acid lining): no point hopping to a shore the boat can't sail from.
  const needs = body.sea ? SEAS[body.sea].boatNeeds : null;
  if (needs && !stats()[needs.flag]) return;

  if (!boatDock(state, world)) {
    // The nearest shore in the region the ship can stand on, with open water beside it.
    const here = shipTile(state, world);
    let best: { x: number; y: number } | null = null;
    for (let y = origin.y; y < origin.y + REGION_SIZE; y++) {
      for (let x = origin.x; x < origin.x + REGION_SIZE; x++) {
        if (surface.terrainAt(x, y) !== Terrain.plain) continue;
        const wet = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => surface.terrainAt(x + dx!, y + dy!) === Terrain.liquid);
        if (wet && (!best || hexDistance(here, { x, y }) < hexDistance(here, best))) best = { x, y };
      }
    }
    if (!best) return;
    // Only if the tanks stay at least half full afterwards: the trip home comes first.
    if (state.ship.fuel - hopFuelTo(state, world, best.x, best.y) < stats().fuelCapacity * 0.5) return;
    if (!relocateShip(state, world, best.x, best.y).ok || !boatDock(state, world)) return;
  }

  // Sweep the water for seabed deposits.
  const know = knowledge(state, body.id, region);
  if (must("launch boat", launchBoat(state, world)) === null) return;
  const mobility = boatMobility(shipTile(state, world));
  const dockAt = () => boatDock(state, world) ?? shipTile(state, world);
  for (let sweep = 0; sweep < 6; sweep++) {
    const loc = state.location;
    if (loc.kind !== "surface" || !loc.rover) break;
    const boat = loc.rover;
    const tx = origin.x + clampTo(boat.x - origin.x + rng.int(-14, 14), REGION_SIZE);
    const ty = origin.y + clampTo(boat.y - origin.y + rng.int(-14, 14), REGION_SIZE);
    const out = findPath(surface, boat, { x: tx, y: ty }, mobility);
    const back = findPath(surface, { x: tx, y: ty }, dockAt(), mobility);
    if (!out || !back || routeEnergy(state, out) + routeEnergy(state, back) + 10 > boat.energy) continue;
    const went = moveRoverTo(state, world, tx, ty);
    if (!went.ok || went.value.stopped) break;
  }
  const loc = state.location;
  if (loc.kind === "surface" && loc.rover) {
    const home = dockAt();
    const moved = moveRoverTo(state, world, home.x, home.y);
    if (!moved.ok || moved.value.stopped) must("recall boat", recallRover(state, world));
    if (state.location.kind === "surface" && state.location.rover) must("stow boat", stowRover(state, world));
  }

  // Work the seabed deposits found, best first, while the hold has room.
  const seams = surface
    .deposits(region)
    .filter((d) => d.id >= SEA_ID_BASE && know.discovered.includes(d.id) && remainingTonnes(know, d) > 0.5 && d.depthM <= stats().drillMaxDepthM)
    .sort((a, b) => COMMODITIES[b.commodity].basePrice * drillRate(state, b) - COMMODITIES[a.commodity].basePrice * drillRate(state, a));
  for (const d of seams) {
    if (holdRoom() < 2) break;
    const r = workDeposit(state, world, d.key);
    if (!r.ok || r.value.stop === "low energy") break;
  }
  // Anything still out (a run that came up short) is fetched before lift-off.
  const after = state.location;
  if (after.kind === "surface" && after.rover) {
    if (!stowRover(state, world).ok) must("recall boat", recallRover(state, world));
  }
}

function returnAndUnload(state: GameState, world: World, must: <T>(label: string, r: Result<T>) => T | null): boolean {
  const loc = state.location;
  if (loc.kind !== "surface" || !loc.rover) return true;
  const home = shipTile(state, world);
  const moved = loc.rover.disabled ? null : must("return to ship", moveRoverTo(state, world, home.x, home.y));
  if (!moved || moved.stopped) must("recall rover", recallRover(state, world));
  return must("stow rover", stowRover(state, world)) !== null;
}

function clampTo(v: number, size: number): number {
  return Math.max(1, Math.min(size - 2, v));
}

/**
 * A strip-fleet ship's demand (AW-315): pay when there's a hold to pay from; otherwise the officers fight it out. A
 * crippled ship calls Helm's tow home. False if the ship ends up stuck.
 */
function settleStripFleet(state: GameState, world: World): boolean {
  const e = state.encounter;
  if (!e || e.kind !== "strip") return !state.encounter;
  if (cargoTonnes(state.ship.cargo) > 0) answerHail(state, "pay");
  for (let i = 0; i < 60 && state.encounter; i++) if (!autoStep(state, "fight").ok) break;
  if (state.encounter) return false;
  if (drivesDead(state)) return callTow(state, world).ok;
  return true;
}

/** Fly; if a raider meets us on the way (AW-20), answer the hail, pay, and carry on: the honest freighter. */
function flyPaying(state: GameState, world: World, target: FlightTarget): Result<unknown> {
  // Already there (a survey run can leave the ship in orbit over its next world).
  const loc = state.location;
  if ("bodyId" in target && loc.kind === "space" && loc.orbiting === target.bodyId) return ok(undefined);
  const r = flyTo(state, world, target);
  if (r.ok || !state.encounter) return r;
  answerContact(state, "hail");
  answerHail(state, "pay");
  return flyTo(state, world, target);
}
