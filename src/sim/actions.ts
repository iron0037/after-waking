/**
 * Every player verb. Each action validates against the current state, then mutates it and
 * advances time. Failures return a reason the UI can show verbatim; they never throw.
 */
import { EMERGENCE_NOTE } from "./deepspace";
import { fillProbeRacks, giantHaze, PROBE_GEAR } from "./probes";
import { planning } from "./planning";
import { SEAS } from "../data/seas";
import { changeRep, clanRefuses, reputation } from "./reputation";
import { arriveDeep, blindFoldFuel, blindFoldRange, deepPointBlockers, isBlindFold } from "./deepspace";
import { covenantOnDocked, noticeArrival, noticeLanding, noticeScan, plicitLeadBoost } from "./covenant";
import { aliensOnArrival, aliensOnDocked, aliensOnLanding, aliensOnScan, aliensOnSpecimens, aliensOnSurvey } from "./aliens";
import { newHomeOnScan, newHomeOnSurvey } from "./newhome";
import { fleetOnDocked } from "./fleet";
import { huntOnFold, stripOnArrival, stripOnDocked } from "./stripfleet";
import { denClearanceChance, outpostAt, outpostOnHex, outpostTitle } from "./outposts";
import { currentOutpost } from "./outpostservices";
import { refreshOutpostBoard } from "./outpostjobs";
import { guardJob, homeReserve, strandingBlocker } from "./saferange";
import { nearestHaven } from "./haven";
import { smugglersArrive } from "./denjobs";
import { helmArrestTerms, isOutlaw, offIntrepid, PARDON_HELM_REP, standOffIntrepid } from "./piracy";
import { diggersLeadOnDocked } from "./leads";
import { injureCrew } from "./injuries";
import { creatureWatch } from "./creatures";
import { clanMods, upgradePriceFor } from "./clan";
import { bodyNickname } from "./nicknames";
import { COMMODITIES, COMMODITY_IDS, CONC_RATIO, CONC_SOURCE, type CommodityId } from "../data/commodities";
import { isConcentrate } from "./refinery";
import {
  denPicket,
  driveDamageMult,
  driveFuelMult,
  drivesDead,
  finishRepairs,
  maybeInterdict,
  routeContact,
  sensorsDead,
  sensorTimeMult,
  startContact,
  type RouteContact,
} from "./combat";
import { matchingSpecimens, researchFor, trackedProjects, upgradeUnlocked } from "./research";
import { CLAN_NAMES, UPGRADES, UPGRADES_BY_ID, type Upgrade } from "../data/ship";
import { bodyPosition, KIND_LABEL, type Body } from "./bodies";
import { burnPath } from "./burnpath";
import { boatMobility, siteOnWater, vehicleCargoT, vehicleEnergyMax, vehicleOf, vehiclesOut } from "./vehicles";
import { fuelPrice, sellCommodity, sellPrice } from "./economy";
import { landingAccess } from "./environment";
import { landingTier, type LandingTier } from "./landing";
import { deepId, distanceLy, INTREPID_POS, isDeepId, positionOf, SPECTRAL } from "./galaxy";
import { canEnter, findPath, type Mobility } from "./pathfinding";
import type { BodySurface, SiteKey, SurfaceDeposit, SurfaceFlora } from "./bodysurface";
import { hexDistance } from "./hex";
import { fail, ok, type Result } from "./result";
import type { Rng } from "./rng";
import {
  addCargo,
  cargoTonnes,
  fitBlocker,
  hasFitted,
  hullOf,
  removeCargo,
  ROVER_SPECIMEN_SLOTS,
  SHIP_SPECIMEN_SLOTS,
  shipMassT,
  shipStats,
  specimenCount,
} from "./ship";
import { advanceTime, log, settlePayroll, withRng, type GameState, type RoverState } from "./state";
import { FLORA_BY_NAME, MINERAL_SPECIMENS } from "../data/catalog";
import { CREATURES_BY_NAME } from "../data/creatures";
import { foundMineralSpecimen, recordFind, rollMineralSpecimen } from "./compendium";
import { specimenFits, specimenKey, worldFor } from "./contracts";
import { awardXp, crewBonuses, retirementsOnDocked } from "./crew";
import { chargeHelmAccount, helmCoversRescue, helmOnDeparture, helmOnDocked, netWorth } from "./helm";
import { bondClan, cheerAll, cheerStation, payShare, sentimentOnDocked } from "./sentiment";
import { effectiveStats, finishRetraining, hasPerk, hasTalent, shipSpecimenSlots } from "./perks";
import { specimenRoomBlocker } from "./racks";
import {
  emptyKnowledge,
  isExplored,
  markExplored,
  Terrain,
  terrainName,
  normalizeKnowledge,
  regionKey,
  regionSignal,
  regionLandShare,
  type Deposit,
  REGION_SIZE,
  TILE_KM,
  type FloraSite,
  type RegionKnowledge,
  type RegionMap,
} from "./surface";
import { formatDuration } from "./time";
import { DAY, dist, HOUR, travelMinutes, type Vec2 } from "./units";
import type { World } from "./world";

export type { Result } from "./result";

// --- tuning ------------------------------------------------------------------------------

export const FOLD_FUEL_PER_T_LY = 0.001;
/** Docking with the Intrepid after folding home (the fold itself is instant). */
export const DOCKING_MINUTES = 30;
export const IN_SYSTEM_FUEL_PER_AU_PER_KT = 0.01;
export const MANEUVER_MINUTES = 20;
export const DESCENT_MINUTES = 2 * HOUR;
export const ASCENT_MINUTES = HOUR;
export const SCAN_MINUTES = HOUR;
export const PROSPECT_MINUTES = 3 * HOUR;
export const DRILL_SETUP_MINUTES = 5 * HOUR;
/** Rover energy per drilling hour; scaled with DRILL_PACE so a tonne costs the same energy. */
export const DRILL_ENERGY_PER_HOUR = 0.525;
/**
 * The slower clock (AW-142): extraction runs at about a third of the old pace, so a trip takes
 * 45-50 days instead of ~30. Per-day costs and rates were halved to match, keeping money per trip.
 */
export const DRILL_PACE = 0.35;
export const ROVER_STOW_MINUTES = 30;
export const PROSPECT_ENERGY = 4;
export const DRILL_SETUP_ENERGY = 6;
export const RECALL_FUEL = 1.5;
export const RECALL_MINUTES = 3 * HOUR;
export const SURVEY_MINUTES = 12 * HOUR;
/** Rover cells recharge from the ship's reactor at this many energy units per hour. */
export const ROVER_CHARGE_PER_HOUR = 10;

/** A stowed rover charges from the ship's reactor as time passes (in flight, in orbit, on the pad). */
export function chargeStowedRover(state: GameState, minutes: number): void {
  const out = vehiclesOut(state);
  const stats = effectiveStats(state);
  const gain = (roverChargePerHour(state) * minutes) / 60;
  if (!out.rover) {
    const stored = state.ship.roverEnergy ?? stats.roverEnergy;
    if (stored < stats.roverEnergy) state.ship.roverEnergy = Math.min(stats.roverEnergy, stored + gain);
  }
  // The boat (AW-17) charges from the same reactor while it's in the bay.
  if (!out.boat && stats.boatEnergy > 0) {
    const stored = state.ship.boatEnergy ?? stats.boatEnergy;
    if (stored < stats.boatEnergy) state.ship.boatEnergy = Math.min(stats.boatEnergy, stored + gain);
  }
}

/** Charge rate at the ship (Fast Charge doubles it). */
export function roverChargePerHour(state: GameState): number {
  return ROVER_CHARGE_PER_HOUR * (hasPerk(state, "fast-charge") ? 2 : 1) * effectiveStats(state).roverChargeMult;
}

/** Multiplier on route time (uprated drive motors). Apply to findPath's step minutes. */
export function routeMinutesMult(state: GameState): number {
  return effectiveStats(state).roverDriveTime;
}
/**
 * Surface crews work two 8-hour shifts a day, so hands-on work takes 1.5x its raw duration.
 * Applies to driving, prospecting and drilling.
 */
export const SHIFT_FACTOR = 1.5;
/** Chance per drilling hour of a plain equipment breakdown; weather and tectonics add to it. */
export const INCIDENT_BASE_PER_HOUR = 0.003;

/**
 * Folding is hard on a ship: afterwards the engineers scrub and re-seat the drive before it can fold
 * again. Longer folds do more damage. (Before the engineer and any rush crews.)
 */
export function foldRefitMinutes(ly: number): number {
  return DAY * (REFIT_BASE_DAYS + REFIT_DAYS_PER_LY * ly);
}

export const REFIT_BASE_DAYS = 6;
export const REFIT_DAYS_PER_LY = 2.25;

// --- where are we ------------------------------------------------------------------------

/** "intrepid" or the id of the system the ship is in. */
/** Where the ship is, as a fold origin: a system id, "intrepid", or a deep-space point id. */
export function currentSystemId(state: GameState): string {
  const loc = state.location;
  return loc.kind === "intrepid" ? "intrepid" : loc.kind === "deep" ? deepId(loc.pos) : loc.systemId;
}

export function shipPosition(state: GameState, world: World): Vec2 | null {
  const loc = state.location;
  if (loc.kind === "intrepid" || loc.kind === "deep") return null;
  if (loc.kind === "surface") {
    const { detail, body } = world.body(loc.bodyId);
    return bodyPosition(detail, body, state.time);
  }
  if (loc.orbiting) {
    const { detail, body } = world.body(loc.orbiting);
    return bodyPosition(detail, body, state.time);
  }
  return loc.pos;
}

// --- folding -----------------------------------------------------------------------------

export interface FoldPlan {
  ly: number;
  fuel: number;
  /** Drive refit after this fold, before the next one. */
  refitMinutes: number;
  blockers: string[];
}

/** How far out a fold may start, as a fraction of the system edge (Fold Calibration: 80%). */
export function foldEdgeFraction(state: GameState): number {
  return hasPerk(state, "fold-calibration") ? 0.8 : 0.98;
}

export function foldPlan(state: GameState, world: World, targetId: string): FoldPlan {
  const from = currentSystemId(state);
  const stats = effectiveStats(state);
  const ly = from === targetId ? 0 : distanceLy(world.galaxy, from, targetId);
  const crew = crewBonuses(state);
  // A blind fold (AW-165): no star to lock onto, so it's shorter-ranged and thirstier. A charted site counts as a star (AW-203).
  const blind = isBlindFold(state, world, targetId);
  const fuel = Math.round(FOLD_FUEL_PER_T_LY * shipMassT(state.ship, stats) * ly * crew.foldFuel * (blind ? blindFoldFuel(state) : 1) * driveFuelMult(state) * 10) / 10;
  const range = stats.foldRangeLy * (blind ? blindFoldRange(state) : 1);
  const blockers: string[] = [];
  if (isDeepId(targetId)) blockers.push(...deepPointBlockers(world, positionOf(world.galaxy, targetId), state));

  if (from === targetId) blockers.push("You're already here.");
  // Dead drives (AW-263): the one fold left is the limp home.
  if (drivesDead(state) && targetId !== "intrepid") blockers.push("The drives are dead: the only fold they'll make is a limp home to the Intrepid.");
  if (state.location.kind === "surface") blockers.push("Launch from the surface first.");
  if (state.location.kind === "space") {
    const edge = world.system(state.location.systemId).edgeAU;
    const pos = shipPosition(state, world) as Vec2;
    if (Math.hypot(pos.x, pos.y) < edge * foldEdgeFraction(state)) {
      blockers.push(`Folds can't start inside the gravity well. Fly out to the system edge (${edge.toFixed(1)} AU).`);
    }
  }
  if (state.time < state.foldReadyAt) {
    blockers.push(`Fold drive refit: ready in ${formatDuration(state.foldReadyAt - state.time)}.`);
  }
  if (state.location.kind === "intrepid" && yardReadyAt(state) > state.time) {
    blockers.push(`Yard work in progress: done in ${formatDuration(yardReadyAt(state) - state.time)}.`);
  }
  if (ly > range) {
    blockers.push(
      blind
        ? `${ly.toFixed(1)} ly is beyond a blind fold's ${range.toFixed(1)} ly (with no star to lock onto, the drive reaches ${Math.round(blindFoldRange(state) * 100)}% of its ${stats.foldRangeLy} ly).`
        : `${ly.toFixed(1)} ly is beyond the drive's ${stats.foldRangeLy} ly range.`,
    );
  }
  if (fuel > state.ship.fuel) blockers.push(`Needs ${fuel} fuel; tanks hold ${state.ship.fuel.toFixed(1)}.`);
  // Quick plotter (AW-207): folds the drive likes.
  const plotter = hasTalent(state, "quick-plotter") ? 0.75 : 1;
  return { ly, fuel, refitMinutes: Math.round(foldRefitMinutes(ly) * crew.foldRefit * clanMods(state).foldRefit * plotter), blockers };
}

/** Arrive at the Intrepid and dock: everything that happens on coming home. */
function dockWithIntrepid(state: GameState, world: World, message: string): void {
  const awayDays = (state.time - (state.lastDockedAt ?? state.time)) / DAY;
  state.location = { kind: "intrepid" };
  advanceTime(state, DOCKING_MINUTES);
  log(state, "travel", message);
  const departWorth = state.helm?.departWorth;
  sentimentOnDocked(state, departWorth === undefined ? null : netWorth(state) - departWorth);
  retirementsOnDocked(state);
  helmOnDocked(state);
  covenantOnDocked(state);
  aliensOnDocked(state, world, awayDays);
  fleetOnDocked(state);
  stripOnDocked(state);
  diggersLeadOnDocked(state, world);
  notePrices(state);
  // Crates for a buyer aboard the Intrepid (AW-297): Helm may search the hold.
  smugglersArrive(state, world, "intrepid");
}

/** Dock from the stand-off point once Helm has cleared your name (AW-297). */
export function dockFromStandOff(state: GameState, world: World): Result {
  if (!offIntrepid(state)) return fail("You're not holding off the Intrepid.");
  if (isOutlaw(state)) return fail("The docking master won't clear an outlaw. Pay Helm's fine first.");
  dockWithIntrepid(state, world, "The docking master clears you in. You're home.");
  return ok(undefined);
}

/**
 * An outlaw with nowhere to go turns themselves in (AW-297): a Helm patrol hauls the ship home, the fine (half again
 * over the usual) goes on the Exchange note, and their name is cleared. Nobody is left out there.
 */
export function turnYourselfIn(state: GameState, world: World): Result<{ fine: number }> {
  if (!isOutlaw(state)) return fail("Helm has nothing against you.");
  if (state.location.kind === "intrepid") return fail("You're docked already.");
  if (state.encounter) return fail("Deal with the ship on your scope first.");
  const { fine } = helmArrestTerms(state);
  const ly = distanceLy(world.galaxy, currentSystemId(state), "intrepid");
  advanceTime(state, Math.round(DAY * (1 + 0.5 * ly)));
  chargeToNote(state, fine);
  changeRep(state, "helm", PARDON_HELM_REP - reputation(state, "helm"), "Turned yourself in");
  cheerAll(state, -10);
  state.denBarred = undefined;
  state.denCleared = undefined;
  dockWithIntrepid(state, world, `A Helm patrol cutter hauled you ${ly.toFixed(1)} ly home in irons. The ${fine.toLocaleString()} cr fine went on your Exchange note, and your name is cleared.`);
  return ok({ fine });
}

// --- a tow home (AW-263) ------------------------------------------------------------------

export const TOW_BASE_CR = 2_500;
export const TOW_CR_PER_LY = 500;
export const TOW_HELM_REP = -3;

/** What a Helm tow home costs from here: credits, and how long it takes. */
export function towTerms(state: GameState, world: World): { cr: number; minutes: number; ly: number } {
  const ly = distanceLy(world.galaxy, currentSystemId(state), "intrepid");
  return { cr: Math.round((TOW_BASE_CR + TOW_CR_PER_LY * ly) / 100) * 100, minutes: Math.round(DAY * (1 + 0.5 * ly)), ly };
}

/** Why the captain can't call a tow right now (empty if they can). Only a ship with dead drives needs one. */
export function towBlockers(state: GameState, world: World): string[] {
  const loc = state.location;
  if (loc.kind === "intrepid") return ["You're docked at the Intrepid."];
  if (!drivesDead(state)) return ["The drives still run: a tow is for a ship that can't move."];
  if (isOutlaw(state)) return ["Helm won't tow an outlaw home. Call the Freebooters, or turn yourself in."];
  if (loc.kind === "surface") return ["Lift off first: the tug meets you in orbit."];
  if (state.encounter) return ["A raider has you under its guns."];
  return [];
}

/**
 * Helm sends a tug: the ship is hauled home and docked. It goes on Helm's account (AW-267), paid off
 * at docking from credits to spare, and costs a little standing.
 */
export function callTow(state: GameState, world: World): Result<{ cr: number; minutes: number }> {
  const why = towBlockers(state, world);
  if (why.length > 0) return fail(why[0]!);
  const { cr, minutes, ly } = towTerms(state, world);
  chargeHelmAccount(state, cr);
  advanceTime(state, minutes);
  changeRep(state, "helm", TOW_HELM_REP, "Towed home by a Helm tug");
  state.denBarred = undefined;
  state.denCleared = undefined;
  dockWithIntrepid(state, world, `A Helm tug hauled the ship ${ly.toFixed(1)} ly home to the Intrepid. Helm put the ${cr.toLocaleString()} cr on your account.`);
  return ok({ cr, minutes });
}

export function fold(state: GameState, world: World, targetId: string): Result {
  if (state.encounter) return fail("A raider has you under its guns.");
  const plan = foldPlan(state, world, targetId);
  if (plan.blockers.length > 0) return fail(plan.blockers[0] as string);

  const fromId = currentSystemId(state);
  // Combat v1: a raider may be waiting as the drive spools up (one roll per departure).
  if (fromId !== "intrepid") {
    const raider = maybeInterdict(state, world, fromId);
    if (raider) return fail(`${raider} hails you as the fold drive spools up.`);
  }
  state.interdictionClear = undefined;
  state.ship.fuel = Math.max(0, state.ship.fuel - plan.fuel);
  state.stats.folds++;
  // A new system: the dens' towers judge you afresh (AW-23).
  state.denBarred = undefined;
  state.denCleared = undefined;
  // Folding is instant (lore). The drive's refit clock starts now.
  state.foldReadyAt = state.time + plan.refitMinutes;
  // The crew tops up the rover's cells from the reactor during the pre-fold checks.
  state.ship.roverEnergy = effectiveStats(state).roverEnergy;
  awardXp(state, "navigation", 15 + 3 * plan.ly);
  // Fold wake (AW-315): the strip-fleet listens for it, and hops near home are loudest.
  huntOnFold(state, positionOf(world.galaxy, fromId), positionOf(world.galaxy, targetId));

  if (fromId === "intrepid") helmOnDeparture(state);
  if (isDeepId(targetId)) {
    arriveDeep(state, world, positionOf(world.galaxy, targetId), plan.ly);
    return ok(undefined);
  }
  if (targetId === "intrepid") {
    // An outlaw isn't cleared to dock (AW-297): they hold station outside and can hail.
    if (isOutlaw(state)) {
      standOffIntrepid(state, plan.ly);
      return ok(undefined);
    }
    dockWithIntrepid(state, world, `Folded ${plan.ly.toFixed(1)} ly home and docked with the Intrepid.`);
    return ok(undefined);
  }

  const detail = world.system(targetId);
  const from = positionOf(world.galaxy, fromId);
  const to = positionOf(world.galaxy, targetId);
  const angle = Math.atan2(from.y - to.y, from.x - to.x); // arrive on the side we came from
  state.location = {
    kind: "space",
    systemId: targetId,
    pos: { x: Math.cos(angle) * detail.edgeAU, y: Math.sin(angle) * detail.edgeAU },
    orbiting: null,
  };
  state.systemArrivedAt = state.time;
  const firstVisit = !state.visitedSystems.includes(targetId);
  if (firstVisit) state.visitedSystems.push(targetId);
  const sys = detail.system;
  log(
    state,
    "travel",
    `Folded ${plan.ly.toFixed(1)} ly to ${sys.name}, a ${SPECTRAL[sys.spectral].label}${firstVisit ? " (first visit)" : ""}. ` +
      `Arrived at the system edge, ${detail.edgeAU.toFixed(1)} AU out. ${detail.bodies.length} bodies on sensors.`,
  );
  noticeArrival(state, world, targetId);
  aliensOnArrival(state, world, targetId);
  stripOnArrival(state, world, targetId);
  return ok(undefined);
}

/**
 * One-click departure: fly out to the system edge if needed, wait for the fold drive to finish
 * charging, then fold. Costs exactly the same time and fuel as doing it by hand.
 */
export function autoFold(state: GameState, world: World, targetId: string): Result<{ waited: number; flewToEdge: boolean }> {
  const prepared = prepareFold(state, world, targetId);
  if (!prepared.ok) return prepared;
  const folded = fold(state, world, targetId);
  if (!folded.ok) return folded;
  return prepared;
}

/**
 * Everything a one-click departure does before the fold itself: fly out to the edge if needed and
 * wait out the refit and the yard. Split from the fold so the UI can show the wait before revealing
 * the destination.
 */
export function prepareFold(state: GameState, world: World, targetId: string): Result<{ waited: number; flewToEdge: boolean }> {
  const plan = foldPlan(state, world, targetId);
  const hard = plan.blockers.filter((b) => !isWaitBlocker(b) && !b.startsWith("Folds can't start inside"));
  if (hard.length > 0) return fail(hard[0] as string);

  let flewToEdge = false;
  if (plan.blockers.some((b) => b.startsWith("Folds can't start inside"))) {
    const edge = flightPlan(state, world, { edge: true });
    if (!edge.ok) return edge;
    if (edge.value.fuel + plan.fuel > state.ship.fuel) return fail("Not enough fuel to reach the edge and fold.");
    const flown = flyTo(state, world, { edge: true });
    if (!flown.ok) return flown;
    flewToEdge = true;
  }
  const waited = Math.max(0, departureReadyAt(state) - state.time);
  if (waited > 0) {
    advanceTime(state, waited);
    log(state, "travel", `Waited ${formatDuration(waited)} for the fold-drive refit${state.location.kind === "intrepid" ? " and the yard" : ""}.`);
  }
  return ok({ waited, flewToEdge });
}

// --- in-system flight --------------------------------------------------------------------

export type FlightTarget = { bodyId: string } | { edge: true };

export interface FlightPlan {
  distanceAU: number;
  minutes: number;
  fuel: number;
  arrival: Vec2;
  /** A raider lurking on the route (AW-20): the burn stops this far along and the encounter opens. */
  contact?: RouteContact;
}

export function flightPlan(state: GameState, world: World, target: FlightTarget): Result<FlightPlan> {
  const loc = state.location;
  if (loc.kind !== "space") return fail(loc.kind === "surface" ? "Launch from the surface first." : "Undock and fold out first.");
  const stats = effectiveStats(state);
  const from = shipPosition(state, world) as Vec2;
  const detail = world.system(loc.systemId);
  // Flight time for a burn of this length, with every speed-up the ship actually gets.
  const burnMinutes = (au: number) =>
    travelMinutes(au, stats.cruiseSpeedC) * (hasPerk(state, "gravity-assist") ? 0.8 : 1) * crewBonuses(state).flightTime * driveDamageMult(state) + MANEUVER_MINUTES;

  let arrival: Vec2;
  let distanceAU: number;
  if ("edge" in target) {
    const r = Math.hypot(from.x, from.y);
    const dir = r > 1e-9 ? { x: from.x / r, y: from.y / r } : { x: 1, y: 0 };
    arrival = { x: dir.x * detail.edgeAU * 1.001, y: dir.y * detail.edgeAU * 1.001 };
    distanceAU = Math.max(0, detail.edgeAU * 1.001 - r);
  } else {
    if (loc.orbiting === target.bodyId) return fail("Already in orbit there.");
    const { body } = world.body(target.bodyId);
    // Lead the target: aim where it will be when we arrive (at the time the burn really takes, AW-208).
    arrival = bodyPosition(detail, body, state.time);
    for (let i = 0; i < 4; i++) arrival = bodyPosition(detail, body, state.time + burnMinutes(burnPath(from, arrival).length));
    // Burns swing around the star rather than through it.
    distanceAU = burnPath(from, arrival).length;
  }

  const minutes = burnMinutes(distanceAU);
  const fuel =
    Math.round(IN_SYSTEM_FUEL_PER_AU_PER_KT * (shipMassT(state.ship, stats) / 1000) * distanceAU * crewBonuses(state).flightFuel * driveFuelMult(state) * 100) / 100;
  const contact = routeContact(state, world, loc.systemId, distanceAU, "edge" in target ? "edge" : target.bodyId);
  return ok({ distanceAU, minutes, fuel, arrival, ...(contact ? { contact } : {}) });
}

export function flyTo(state: GameState, world: World, target: FlightTarget): Result<FlightPlan> {
  if (state.encounter) return fail("A raider has you under its guns.");
  if (state.probeDive) return fail("A probe is still on its way down: see it through first.");
  const planned = flightPlan(state, world, target);
  if (!planned.ok) return planned;
  const plan = planned.value;
  if (plan.fuel > state.ship.fuel) return fail(`Needs ${plan.fuel} fuel for the burn; tanks hold ${state.ship.fuel.toFixed(1)}.`);

  const loc = state.location;
  if (loc.kind !== "space") return fail("Not in flight.");
  // A raider on the route: the burn stops where they're met, and the encounter takes over.
  if (plan.contact) {
    const f = plan.contact.fraction;
    const from = shipPosition(state, world) as Vec2;
    state.ship.fuel -= Math.round(plan.fuel * f * 100) / 100;
    advanceTime(state, plan.minutes * f);
    loc.pos = burnPath(from, plan.arrival).at(f);
    loc.orbiting = null;
    const dest = "bodyId" in target ? world.body(target.bodyId).body.name : "the system edge";
    return fail(startContact(state, world, loc.systemId, plan.contact, target, dest, plan.minutes));
  }
  state.ship.fuel -= plan.fuel;
  advanceTime(state, plan.minutes);
  awardXp(state, "navigation", 3 + Math.min(10, 2 * plan.distanceAU));
  loc.pos = plan.arrival;
  loc.orbiting = "bodyId" in target ? target.bodyId : null;
  if ("bodyId" in target) {
    const { body } = world.body(target.bodyId);
    log(state, "travel", `Entered orbit around ${body.name} after ${formatDuration(plan.minutes)} (${plan.distanceAU.toFixed(2)} AU).`);
  } else {
    log(state, "travel", `Reached the system edge. Clear to fold.`);
  }
  return ok(plan);
}

// --- orbit -------------------------------------------------------------------------------

function orbitingBody(state: GameState, world: World): Body | null {
  const loc = state.location;
  return loc.kind === "space" && loc.orbiting ? world.body(loc.orbiting).body : null;
}

/** Sensor tier in effect for a body: the ship's array, plus one if we flew a detailed survey there. */
export function sensorTierFor(state: GameState, bodyId: string): number {
  return effectiveStats(state).sensorTier + ((state.surveyedBodies ?? []).includes(bodyId) ? 1 : 0);
}

/** Sensor tier for orbital region readings: the array, a survey, and the Sensor Calibration and Long Ears perks. */
export function orbitalSensorTier(state: GameState, bodyId: string): number {
  return sensorTierFor(state, bodyId) + (hasPerk(state, "sensor-calibration") ? 1 : 0) + (hasPerk(state, "long-ears") ? 1 : 0);
}

/**
 * What a world looks worth from orbit: the estimated value of its richest region (and the average),
 * read the way the landing chart reads it (orbital sensor tier, drill reach). Null if unscanned or
 * without a surface.
 */
/** A region's orbital reading for this captain: what's still in the ground (worked seams read as what's left, AW-228). */
export function regionReading(state: GameState, body: Body, region: number, sensorTier: number, reachM = Infinity): number {
  return regionSignal(state.seed, body, region, sensorTier, reachM, state.regions[regionKey(body.id, region)]?.extracted);
}

/**
 * The region the landing chart suggests: the strongest reading, halved for regions already visited, skipping open sea
 * (AW-210). Readings count only what's left, so a worked-out region drops away (AW-228).
 */
const setDownCache = new WeakMap<object, Map<number, Vec2 | null>>();

/**
 * Where the ship sets down coming from orbit (AW-270, AW-271): the region's landing point if it's open
 * ground, else the nearest hex in the region the ship could hop to (open, level ground, rough included).
 * Some ocean regions have only rough ground ashore, so their landing point is at sea. Null: no ground at all.
 * The landing point itself never moves, so deposits placed around it stay where they are.
 */
export function setDownSpot(world: World, bodyId: string, region: number): Vec2 | null {
  const surface = world.surface(bodyId);
  let cache = setDownCache.get(surface);
  if (!cache) setDownCache.set(surface, (cache = new Map()));
  if (cache.has(region)) return cache.get(region) ?? null;
  const p = surface.landing(region);
  let spot: Vec2 | null = canEnter(surface, p.x, p.y, false) ? p : null;
  if (!spot) {
    const o = surface.origin(region);
    let bestD = Infinity;
    for (let y = o.y; y < o.y + REGION_SIZE; y++) {
      for (let x = o.x; x < o.x + REGION_SIZE; x++) {
        if (surface.regionAt(x, y) !== region || !canEnter(surface, x, y, false)) continue;
        const d = hexDistance(p, { x, y });
        if (d < bestD) [bestD, spot] = [d, { x, y }];
      }
    }
  }
  cache.set(region, spot);
  return spot;
}

/** Whether the ship can set down in this region at all: the region pickers never suggest one it can't (AW-270). */
export function canSetDownIn(state: GameState, body: Body, region: number): boolean {
  return setDownSpot(worldFor(state.seed, state.worldGen ?? 1), body.id, region) !== null;
}

export function suggestedRegion(state: GameState, body: Body, sensorTier: number, reachM: number): number {
  let best = 0;
  let bestScore = -1;
  for (let r = 0; r < body.regions; r++) {
    const visited = (state.regions[regionKey(body.id, r)]?.visits ?? 0) > 0;
    if (regionLandShare(state.seed, body, r) < 0.05 || !canSetDownIn(state, body, r)) continue;
    const score = regionReading(state, body, r, sensorTier, reachM) * (visited ? 0.5 : 1);
    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  }
  return best;
}

export function bodyValueEstimate(state: GameState, body: Body): { best: number; average: number } | null {
  if (body.regions === 0 || !state.scannedBodies.includes(body.id)) return null;
  const tier = orbitalSensorTier(state, body.id);
  const reach = effectiveStats(state).drillMaxDepthM;
  let best = 0;
  let sum = 0;
  for (let r = 0; r < body.regions; r++) {
    const v = regionReading(state, body, r, tier, reach);
    sum += v;
    if (v > best) best = v;
  }
  return { best, average: sum / body.regions };
}

/** Hunch (captain): the region a gut feeling points to, read as if the sensors were perfect. Null without the perk. */
export function hunchRegion(state: GameState, body: Body): number | null {
  if (!hasPerk(state, "hunch") || body.regions === 0) return null;
  let best = 0;
  let bestScore = -1;
  for (let r = 0; r < body.regions; r++) {
    // A hunch is still a place to land (AW-270).
    if (!canSetDownIn(state, body, r)) continue;
    const visited = (state.regions[regionKey(body.id, r)]?.visits ?? 0) > 0;
    const score = regionReading(state, body, r, 3, effectiveStats(state).drillMaxDepthM) * (visited ? 0.5 : 1);
    if (score > bestScore) [best, bestScore] = [r, score];
  }
  return bestScore < 0 ? null : best;
}

/**
 * Market Wire (comms): where each commodity's price is heading over the next `days`, assuming the
 * usual drift back toward normal and the glut of recent sales clearing. Null without the perk.
 */
export function marketForecast(state: GameState, days = 7): Partial<Record<CommodityId, number>> | null {
  if (!hasPerk(state, "market-wire")) return null;
  const market = structuredClone(state.market);
  for (const id of Object.keys(market.mult) as CommodityId[]) {
    market.mult[id] = 1 + (market.mult[id] - 1) * Math.pow(0.92, days);
    market.glut[id] *= Math.pow(0.97, days);
  }
  const out: Partial<Record<CommodityId, number>> = {};
  for (const id of Object.keys(market.mult) as CommodityId[]) out[id] = sellPrice(market, id);
  return out;
}

/** How far (in hexes) the rover's or ship's sensors sweep on this body: array tier, survey, and the science officer. */
export function sensorRadius(state: GameState, bodyId: string): number {
  // Survey Pattern (AW-182): on a planned auto-explore sweep, lanes run out to the sensors' full edge.
  const lanes = state.location.kind === "surface" && state.location.surveyPattern ? 1 : 0;
  return Math.max(1, 2 + sensorTierFor(state, bodyId) + crewBonuses(state).sensorRadius + lanes);
}

/**
 * Engineering experience per hour the drill runs (AW-349). Most of an engineer's learning comes from the rig now,
 * not from its breakdowns: a career of steady mining levels them about as fast as the navigator and the captain.
 */
export const ENGINEERING_XP_PER_DRILL_HOUR = 0.08;

/** Tonnes per hour from a deposit: the drill, the grade, and the engineer. */
export function drillRate(state: GameState, d: Deposit): number {
  return effectiveStats(state).drillRateTph * DRILL_PACE * (0.4 + d.grade) * crewBonuses(state).drillRate * clanMods(state).drillRate;
}

/** A slow, careful orbital pass: sharper region readings and wider rover detection on this body. */
/** A detailed survey's duration (Close Orbit halves it). */
export function surveyMinutes(state: GameState): number {
  return SURVEY_MINUTES * (hasPerk(state, "close-orbit") ? 0.5 : 1) * clanMods(state).scanTime * sensorTimeMult(state);
}

/** A standard scan's duration (damaged sensors take longer, AW-263). */
export function scanMinutes(state: GameState): number {
  return SCAN_MINUTES * clanMods(state).scanTime * sensorTimeMult(state);
}

/** Prospector's Eye: the survey charts every deposit on the world, so they're known before landing. */
/**
 * Prospector's Eye: when the ship sets down, its sensors mark every deposit in that region as an
 * unidentified reading ("?"). What each one is stays unknown until the rover's sensors get close.
 */
function senseRegionDeposits(state: GameState, world: World, bodyId: string, region: number): void {
  if (!hasPerk(state, "prospectors-eye")) return;
  const hidden = hasPerk(state, "hidden-seams");
  const know = knowledge(state, bodyId, region);
  const sensed = (know.sensed ??= []);
  let n = 0;
  for (const d of world.surface(bodyId).deposits(region)) {
    if ((d.hidden && !hidden) || know.discovered.includes(d.id) || sensed.includes(d.id)) continue;
    sensed.push(d.id);
    n++;
  }
  if (n > 0) log(state, "discovery", `The ship's sensors mark ${n} unidentified deposit reading${n === 1 ? "" : "s"} in this region.`);
}

export function surveyBody(state: GameState, world: World): Result<Body> {
  const body = orbitingBody(state, world);
  if (!body) return fail("Enter orbit first.");
  if (!state.scannedBodies.includes(body.id)) return fail("Run the standard scan first.");
  state.surveyedBodies ??= [];
  if (state.surveyedBodies.includes(body.id)) return fail("Already surveyed in detail.");
  if (body.regions === 0) return fail("There's no surface to survey.");
  if (sensorsDead(state)) return fail("The sensors are knocked out: the Intrepid's yard can repair them.");
  advanceTime(state, surveyMinutes(state));
  state.surveyedBodies.push(body.id);
  awardXp(state, "science", 25);
  log(state, "discovery", `Detailed survey of ${body.name} complete. Region readings sharpened; rover sensors will reach farther here.`);
  aliensOnSurvey(state, world, body.id);
  newHomeOnSurvey(state, world, body.id);
  return ok(body);
}

export function scanBody(state: GameState, world: World): Result<Body> {
  const body = orbitingBody(state, world);
  if (!body) return fail("Enter orbit first.");
  if (state.scannedBodies.includes(body.id)) return ok(body);
  if (sensorsDead(state)) return fail("The sensors are knocked out: the Intrepid's yard can repair them.");
  advanceTime(state, scanMinutes(state));
  state.scannedBodies.push(body.id);
  awardXp(state, "science", 8);
  noticeScan(state, body.id);
  const top = (Object.entries(body.resources) as [CommodityId, number][])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id]) => COMMODITIES[id].name.toLowerCase());
  log(
    state,
    "discovery",
    `Scanned ${body.name}: ${KIND_LABEL[body.kind].toLowerCase()}, ${body.gravityG.toFixed(2)} g, ${Math.round(body.tempC)} °C.` +
      (top.length ? ` Strongest readings: ${top.join(", ")}.` : " No mineral signatures.") +
      (body.sea ? ` ${SEAS[body.sea].note}` : "") +
      ((body.kind === "gasGiant" || body.kind === "iceGiant") && giantHaze(state, body) ? " Organic haze in the upper clouds: something may live below." : "") +
      (body.life ? (body.sea ? " Life signs in the seas." : " Life signs detected.") : ""),
  );
  aliensOnScan(state, world, body.id);
  newHomeOnScan(state, world, body.id);
  return ok(body);
}

/** Bodies in a system the current ship could set down on and mine (ignores scans and fuel). */
export function landableBodies(state: GameState, world: World, systemId: string): Body[] {
  const ratings = effectiveStats(state).ratings;
  return world
    .system(systemId)
    .bodies.filter((b) => b.regions > 0 && Object.keys(b.resources).length > 0 && landingAccess(b, ratings).ok);
}

/** Each scanned body's landing tier for the ship in use (AW-247); unscanned bodies are left out. */
export function landingTiers(state: GameState, world: World, systemId: string): Map<string, LandingTier> {
  const ratings = effectiveStats(state).ratings;
  const out = new Map<string, LandingTier>();
  for (const b of world.system(systemId).bodies) if (state.scannedBodies.includes(b.id)) out.set(b.id, landingTier(b, ratings));
  return out;
}

export function landingBlockers(state: GameState, world: World, region: number): string[] {
  const body = orbitingBody(state, world);
  if (!body) return ["Enter orbit first."];
  const blockers: string[] = [];
  if (state.encounter) blockers.push("A raider has you under its guns.");
  if (!state.scannedBodies.includes(body.id)) blockers.push("Scan the body before landing.");
  blockers.push(...landingAccess(body, effectiveStats(state).ratings).reasons);
  if (body.regions > 0 && (region < 0 || region >= body.regions || !Number.isInteger(region))) {
    blockers.push("Choose a valid landing region.");
  } else if (body.regions > 0) {
    // Ocean worlds (AW-17): the ship needs an island to set down on.
    if (!setDownSpot(world, body.id, region)) blockers.push("No dry land in this region to set down on. Pick another.");
  }
  const fuel = surfaceBurnFuel(state, body);
  if (fuel > state.ship.fuel) blockers.push(`Descent needs ${fuel} fuel.`);
  // A pirate's den that turned you away won't hear you again until you've left the system (AW-23).
  const den = outpostAt(world, body.id, region);
  if (den?.clan === "freebooters" && state.denBarred === currentSystemId(state)) blockers.push(`${den.name} won't clear you again this visit.`);
  // A clan that's turned hostile won't let you set down at its outpost at all (AW-297).
  if (den && den.clan !== "freebooters" && clanRefuses(state, den.clan)) blockers.push(`${den.name} won't clear you to land: ${CLAN_NAMES[den.clan]} want nothing to do with you.`);
  return blockers;
}

/** Fuel for one descent or ascent: heavier ships and stronger gravity cost more. */
export function surfaceBurnFuel(state: GameState, body: Body): number {
  return Math.round(0.4 * Math.max(0.05, body.gravityG) * (shipMassT(state.ship) / 1000) * effectiveStats(state).surfaceBurnMult * 10) / 10;
}

export function knowledge(state: GameState, bodyId: string, region: number): RegionKnowledge {
  const key = regionKey(bodyId, region);
  return normalizeKnowledge((state.regions[key] ??= emptyKnowledge()));
}

export function land(state: GameState, world: World, region: number): Result {
  const blockers = landingBlockers(state, world, region);
  if (blockers.length > 0) return fail(blockers[0] as string);
  const body = orbitingBody(state, world) as Body;
  const loc = state.location;
  if (loc.kind !== "space") return fail("Not in orbit.");
  // A pirate's den clears you to land, or doesn't (AW-23): the better the Freebooters think of you, the likelier.
  const den = outpostAt(world, body.id, region);
  if (den?.clan === "freebooters" && state.denCleared !== loc.systemId) {
    const cleared = withRng(state, (rng) => rng.next()) < denClearanceChance(state);
    if (!cleared) {
      state.denBarred = loc.systemId;
      denPicket(state, world, loc.systemId, den.name);
      return fail(`${den.name}'s tower refuses you clearance, and a den ship is coming up to see you off.`);
    }
    state.denCleared = loc.systemId;
    log(state, "info", `${den.name}'s tower clears you to land.`);
  }
  state.ship.fuel -= surfaceBurnFuel(state, body);
  advanceTime(state, DESCENT_MINUTES);
  state.location = {
    kind: "surface",
    systemId: loc.systemId,
    bodyId: body.id,
    region,
    rover: null,
    ship: setDownSpot(world, body.id, region) ?? world.surface(body.id).landing(region),
    globalCoords: true,
  };
  knowledge(state, body.id, region).visits++;
  state.stats.landings++;
  revealAt(state, world, body.id, state.location.ship as Vec2);
  log(state, "travel", `Set down on ${body.name}, region ${region + 1} of ${body.regions}.`);
  // An outpost here puts its work on the board (AW-23).
  const outpost = outpostAt(world, body.id, region);
  if (outpost) {
    refreshOutpostBoard(state, world, outpost);
    smugglersArrive(state, world, outpost.id);
    log(state, "info", `${outpost.name} is beside the pad. Enter it from the toolbar for its fuel, shop and jobs.`);
  }
  senseRegionDeposits(state, world, body.id, region);
  noticeLanding(state, body.id, region);
  aliensOnLanding(state, world, body.id, region);
  return ok(undefined);
}

export function launch(state: GameState, world: World): Result {
  const loc = state.location;
  if (loc.kind !== "surface") return fail("Not on a surface.");
  if (loc.rover) return fail("Recover the rover before launching.");
  const { body } = world.body(loc.bodyId);
  const fuel = surfaceBurnFuel(state, body);
  if (fuel > state.ship.fuel) return fail(`Ascent needs ${fuel} fuel. You're stranded until someone brings plicite.`);
  state.ship.fuel -= fuel;
  advanceTime(state, ASCENT_MINUTES);
  state.location = { kind: "space", systemId: loc.systemId, pos: { x: 0, y: 0 }, orbiting: body.id };
  log(state, "travel", `Lifted off ${body.name} and returned to orbit.`);
  return ok(undefined);
}

// --- rover -------------------------------------------------------------------------------
//
// On the surface, the rover and ship use planet-wide hex coordinates (see bodysurface.ts).
// Regions are storage: each keeps its own RegionKnowledge, and sites are keyed "region:id".

interface SurfaceCtx {
  surface: BodySurface;
  bodyId: string;
  rover: RoverState;
}

function surfaceCtx(state: GameState, world: World): Result<SurfaceCtx> {
  const loc = state.location;
  if (loc.kind !== "surface") return fail("Not on a surface.");
  if (!loc.rover) return fail("Deploy the rover first.");
  return ok({ surface: world.surface(loc.bodyId), bodyId: loc.bodyId, rover: loc.rover });
}

/** Where the ship stands, in planet-wide coordinates. */
export function shipTile(state: GameState, world: World): Vec2 {
  const loc = state.location;
  if (loc.kind !== "surface") return { x: 0, y: 0 };
  return loc.ship ?? world.surface(loc.bodyId).landing(loc.region);
}

/** The region the rover is in (or the ship, while the rover is stowed). */
export function activeRegion(state: GameState, world: World): number {
  const loc = state.location;
  if (loc.kind !== "surface") return 0;
  const p = loc.rover ?? shipTile(state, world);
  return world.surface(loc.bodyId).regionAt(p.x, p.y) ?? loc.region;
}

export function currentRegion(state: GameState, world: World): RegionMap | null {
  const loc = state.location;
  return loc.kind === "surface" ? world.region(loc.bodyId, activeRegion(state, world)) : null;
}

export const HOP_MINUTES = 90;

/** Fuel for a short hop to a new landing spot nearby: half a descent. */
export function hopFuel(state: GameState, world: World): number {
  const loc = state.location;
  if (loc.kind !== "surface") return 0;
  return Math.max(0.3, Math.round(surfaceBurnFuel(state, world.body(loc.bodyId).body) * 5) / 10);
}

/** Fuel to hop to (x, y): the base hop, plus more the farther it goes (a region's width doubles it). */
export function hopFuelTo(state: GameState, world: World, x: number, y: number): number {
  const here = shipTile(state, world);
  const d = hexDistance(here, { x, y });
  return Math.round(hopFuel(state, world) * (1 + d / REGION_SIZE) * (hasPerk(state, "hop-master") ? 0.5 : 1) * 10) / 10;
}

/** Lift off and set down elsewhere (any region), so far deposits come within rover range. */
export function relocateShip(state: GameState, world: World, x: number, y: number): Result {
  const loc = state.location;
  if (loc.kind !== "surface") return fail("Not on a surface.");
  if (loc.rover) return fail("Stow the rover before moving the ship.");
  const surface = world.surface(loc.bodyId);
  if (!canEnter(surface, x, y, false)) return fail("The ship can't set down there: it needs open, level ground.");
  const here = shipTile(state, world);
  if (here.x === x && here.y === y) return fail("The ship is already there.");
  const fuel = hopFuelTo(state, world, x, y);
  if (fuel > state.ship.fuel) return fail(`That hop needs ${fuel} fuel.`);
  // Hopping into an outpost's region is arriving there (AW-260). A pirate's den clears ships coming
  // down from orbit, where its tower can see them: a hop can't slip past that.
  const from = surface.regionAt(here.x, here.y);
  const to = surface.regionAt(x, y);
  const arriving = to !== null && to !== from ? outpostAt(world, loc.bodyId, to) : undefined;
  if (arriving && arriving.clan !== "freebooters" && clanRefuses(state, arriving.clan)) {
    return fail(`${arriving.name} won't clear you to land: ${CLAN_NAMES[arriving.clan]} want nothing to do with you.`);
  }
  if (arriving?.clan === "freebooters" && state.denCleared !== loc.systemId) {
    return fail(
      state.denBarred === loc.systemId
        ? `${arriving.name} won't clear you again this visit.`
        : `${arriving.name}'s tower only clears ships coming down from orbit. Lift off and land in region ${(to ?? 0) + 1} to ask.`,
    );
  }
  state.ship.fuel -= fuel;
  advanceTime(state, HOP_MINUTES);
  loc.ship = { x, y };
  visitRegion(state, world, loc.bodyId, x, y);
  revealAt(state, world, loc.bodyId, loc.ship);
  log(state, "travel", `Hopped the ship ${Math.round(hexDistance(here, { x, y }) * TILE_KM)} km to a new landing site.`);
  const landedIn = surface.regionAt(x, y);
  if (landedIn !== null) senseRegionDeposits(state, world, loc.bodyId, landedIn);
  if (arriving) {
    refreshOutpostBoard(state, world, arriving);
    smugglersArrive(state, world, arriving.id);
    log(state, "info", `${arriving.name} is nearby. Enter it from the toolbar for its fuel, shop and jobs.`);
  }
  return ok(undefined);
}

/** First arrival in a region (by rover or ship hop) counts as a visit, for map painting. */
export function visitRegion(state: GameState, world: World, bodyId: string, x: number, y: number): void {
  const region = world.surface(bodyId).regionAt(x, y);
  if (region === null) return;
  const know = knowledge(state, bodyId, region);
  if (know.visits === 0) {
    know.visits = 1;
    log(state, "travel", `Entered region ${region + 1} of ${world.body(bodyId).body.regions}.`);
  }
}

/** Charge the rover's cells to full (taking time), then roll it out beside the ship. */
export function deployRover(state: GameState, world: World): Result<{ chargedHours: number }> {
  const loc = state.location;
  if (loc.kind !== "surface") return fail("Not on a surface.");
  if (loc.rover) return fail("The rover is already out.");
  const full = effectiveStats(state).roverEnergy;
  const stored = Math.min(full, state.ship.roverEnergy ?? full);
  const chargedHours = (full - stored) / roverChargePerHour(state);
  advanceTime(state, 15 + chargedHours * HOUR);
  state.ship.roverEnergy = full;
  const home = shipTile(state, world);
  loc.rover = { x: home.x, y: home.y, energy: full, cargo: {}, hull: effectiveStats(state).roverHull, ...(hasPerk(state, "long-shifts") ? { spareCells: true } : {}) };
  revealAround(state, world);
  return ok({ chargedHours });
}

/** Share of a full charge in the Long Shifts spare cell pack. */
export const SPARE_CELLS_SHARE = 0.5;
/** Minutes to swap the spare pack in. */
const SPARE_SWAP_MINUTES = 20;

/** Long Shifts (AW-213): the energy still waiting in the rover's spare cell pack, or 0 if it's used or not carried. */
export function spareCellEnergy(state: GameState, rover: RoverState): number {
  // Long Shifts packs a spare for whichever vehicle goes out, sized to its cells (AW-374).
  return rover.spareCells ? vehicleEnergyMax(state, vehicleOf(rover)) * SPARE_CELLS_SHARE : 0;
}

/**
 * Long Shifts: when a job needs more than the cells hold, the crew plugs in the spare pack (once per trip out)
 * instead of driving home to recharge. No button: it happens when it's needed.
 */
function useSpareCells(state: GameState, rover: RoverState, need: number): void {
  if (rover.energy >= need) return;
  const spare = spareCellEnergy(state, rover);
  if (spare <= 0) return;
  rover.energy = Math.min(vehicleEnergyMax(state, vehicleOf(rover)), rover.energy + spare);
  rover.spareCells = false;
  advanceTime(state, SPARE_SWAP_MINUTES);
  log(state, "info", `The ${vehicleOf(rover)} crew plugged in the spare cell pack.`);
}

/** How the rover gets around: climbing gear, and Ground Navigator's way with rough ground. */
export function roverMobility(state: GameState): Mobility {
  return { canClimb: effectiveStats(state).roverCanClimb, roughAsPlain: hasPerk(state, "ground-navigator") };
}

/** Multiplier on route energy (Pathfinder: 10% less). Apply to findPath's step energy. */
export function routeEnergyMult(state: GameState): number {
  return hasPerk(state, "pathfinder") ? 0.9 : 1;
}

/** Energy to drive a planned route, with the crew's perks. */
export function routeEnergy(state: GameState, path: readonly { energy: number }[] | null): number {
  return (path ?? []).reduce((sum, s) => sum + s.energy, 0) * routeEnergyMult(state);
}

/** How the vehicle being driven gets around: the boat on water, the rover on land. */
export function vehicleMobility(state: GameState, world: World): Mobility {
  const loc = state.location;
  return loc.kind === "surface" && loc.rover && vehicleOf(loc.rover) === "boat" ? boatMobility(shipTile(state, world)) : roverMobility(state);
}

/** Multiplier on route minutes: the rover's drive motors, or the boat's own (AW-370). */
export function vehicleMinutesMult(state: GameState): number {
  const loc = state.location;
  return loc.kind === "surface" && loc.rover && vehicleOf(loc.rover) === "boat" ? effectiveStats(state).boatDriveTime : routeMinutesMult(state);
}

/** Drive (or sail) toward (x, y), across region borders if needed. Stops early if energy runs short. */
export function moveRoverTo(state: GameState, world: World, x: number, y: number): Result<{ steps: number; stopped: string | null }> {
  const ctx = surfaceCtx(state, world);
  if (!ctx.ok) return ctx;
  const { surface, rover, bodyId } = ctx.value;
  if (rover.disabled) return fail("The rover is disabled. Recall it with the ship.");
  if (rover.x === x && rover.y === y) return ok({ steps: 0, stopped: null });
  // The boat may pass over the ship's hex between waters, but can't stop there (AW-245).
  const shipAt = shipTile(state, world);
  if (vehicleOf(rover) === "boat" && shipAt.x === x && shipAt.y === y) return fail("The boat can't come ashore. Sail it beside the ship to stow it.");
  // Safe range (AW-237): not somewhere it can't get home from.
  const stranding = strandingBlocker(state, world, x, y);
  if (stranding) return fail(stranding);
  const boat = vehicleOf(rover) === "boat";
  const path = findPath(surface, rover, { x, y }, vehicleMobility(state, world));
  const energyMult = routeEnergyMult(state);
  // The drive motors are the rover's; the boat keeps its own pace.
  const minutesMult = vehicleMinutesMult(state);
  if (!path) return fail(boat ? "No open water route there." : "No route there for this rover.");
  let steps = 0;
  for (const step of path) {
    useSpareCells(state, rover, step.energy * energyMult);
    if (rover.energy < step.energy * energyMult) {
      return ok({ steps, stopped: "Rover energy too low to continue." });
    }
    rover.energy -= step.energy * energyMult;
    rover.x = step.x;
    rover.y = step.y;
    advanceTime(state, step.minutes * SHIFT_FACTOR * minutesMult);
    steps++;
    visitRegion(state, world, bodyId, step.x, step.y);
    revealAround(state, world);
    // Creatures move as the rover does; a hunter that catches it gets a fight (AW-216).
    const fight = creatureWatch(state, world, step.minutes * SHIFT_FACTOR * minutesMult);
    if (fight && (fight.outcome === "disabled" || fight.outcome === "broke off")) return ok({ steps, stopped: fight.text });
  }
  return ok({ steps, stopped: null });
}

export function revealAround(state: GameState, world: World): void {
  const ctx = surfaceCtx(state, world);
  if (ctx.ok) revealAt(state, world, ctx.value.bodyId, ctx.value.rover);
}

/** Sweep the sensors (the rover's, or the ship's on the pad) around `center`, across region borders. */
export interface SensorSweep {
  /** Terrain sweep radius, in hexes. */
  radius: number;
  /** Deposits are identified out to here (the terrain sweep). */
  depositRange: number;
  /** Plant sites are identified out to here (the terrain sweep). */
  floraRange: number;
  /** Deposits beyond depositRange but within this show as unidentified readings (Seam Sense). */
  depositSenseRange: number;
  /** Plant sites beyond floraRange but within this show as unidentified readings (Field Botanist). */
  floraSenseRange: number;
  /** Hidden Seams: the hidden deposit layer is detectable. */
  hiddenSeams: boolean;
  /** Ecologist: the hidden plant layer is detectable. */
  hiddenFlora: boolean;
}

/** The sensors' reach on this body. The UI's drive preview uses this too, so both agree on what's found. */
export function sensorSweep(state: GameState, bodyId: string): SensorSweep {
  const radius = sensorRadius(state, bodyId);
  return {
    radius,
    depositRange: radius,
    floraRange: radius,
    depositSenseRange: Math.floor(radius * (hasPerk(state, "seam-sense") ? 1.5 : 1)),
    floraSenseRange: Math.floor(radius * (hasPerk(state, "field-botanist") ? 1.5 : 1)),
    hiddenSeams: hasPerk(state, "hidden-seams"),
    hiddenFlora: hasPerk(state, "ecologist"),
  };
}

/** Would a sweep centered at `center` detect this deposit? */
export function detectsDeposit(sweep: SensorSweep, center: Vec2, d: { x: number; y: number; hidden?: boolean }): boolean {
  return (!d.hidden || sweep.hiddenSeams) && hexDistance(d, center) <= sweep.depositRange;
}

/** Would a sweep centered at `center` detect this plant site? */
export function detectsFlora(sweep: SensorSweep, center: Vec2, f: { x: number; y: number; hidden?: boolean }): boolean {
  return (!f.hidden || sweep.hiddenFlora) && hexDistance(f, center) <= sweep.floraRange;
}

/** Would a sweep at `center` sense (but not identify) this deposit? Seam Sense's outer ring. */
export function sensesDeposit(sweep: SensorSweep, center: Vec2, d: { x: number; y: number; hidden?: boolean }): boolean {
  return (!d.hidden || sweep.hiddenSeams) && hexDistance(d, center) <= sweep.depositSenseRange;
}

/** Would a sweep at `center` sense (but not identify) this plant site? Field Botanist's outer ring. */
export function sensesFlora(sweep: SensorSweep, center: Vec2, f: { x: number; y: number; hidden?: boolean }): boolean {
  return (!f.hidden || sweep.hiddenFlora) && hexDistance(f, center) <= sweep.floraSenseRange;
}

function revealAt(state: GameState, world: World, bodyId: string, center: Vec2): void {
  const surface = world.surface(bodyId);
  const sweep = sensorSweep(state, bodyId);
  const { radius, depositSenseRange, floraSenseRange } = sweep;
  const foundDeposits: SurfaceDeposit[] = [];
  const foundFlora: SurfaceFlora[] = [];
  let sensed = 0;
  for (const region of surface.regionsNear(center, Math.max(radius, depositSenseRange, floraSenseRange))) {
    const know = knowledge(state, bodyId, region);
    const o = surface.origin(region);
    markExplored(know, center.x - o.x, center.y - o.y, radius);
    for (const d of surface.deposits(region)) {
      if (know.discovered.includes(d.id)) continue;
      if (detectsDeposit(sweep, center, d)) {
        know.discovered.push(d.id);
        if (know.sensed) know.sensed = know.sensed.filter((id) => id !== d.id);
        foundDeposits.push(d);
      } else if (sensesDeposit(sweep, center, d) && !(know.sensed ??= []).includes(d.id)) {
        know.sensed.push(d.id);
        sensed++;
      }
    }
    for (const f of surface.flora(region)) {
      if (know.floraFound.includes(f.id)) continue;
      if (detectsFlora(sweep, center, f)) {
        know.floraFound.push(f.id);
        if (know.floraSensed) know.floraSensed = know.floraSensed.filter((id) => id !== f.id);
        foundFlora.push(f);
      } else if (sensesFlora(sweep, center, f) && !(know.floraSensed ??= []).includes(f.id)) {
        know.floraSensed.push(f.id);
        sensed++;
      }
    }
  }
  if (sensed > 0) log(state, "discovery", `Sensors flag ${sensed} unidentified reading${sensed === 1 ? "" : "s"} at the edge of their range.`);
  awardXp(state, "science", 2 * (foundDeposits.length + foundFlora.length));
  if (foundDeposits.length + foundFlora.length > 0) cheerStation(state, "science", Math.min(2, foundDeposits.length + foundFlora.length));
  if (foundDeposits.length > 0) {
    const names = foundDeposits.map((d) => COMMODITIES[d.commodity].name.toLowerCase());
    log(
      state,
      "discovery",
      `Sensors picked up ${foundDeposits.length === 1 ? "a deposit" : `${foundDeposits.length} deposits`}: ${names.join(", ")}.`,
    );
  }
  if (foundFlora.length > 0) {
    log(state, "discovery", `Plant life spotted: ${[...new Set(foundFlora.map((f) => f.species))].join(", ")}.`);
  }
}

/** A known deposit, by key, with its region's knowledge. */
export function surfaceDeposit(
  state: GameState,
  world: World,
  key: SiteKey,
): { deposit: SurfaceDeposit; know: RegionKnowledge } | null {
  const loc = state.location;
  if (loc.kind !== "surface") return null;
  const deposit = world.surface(loc.bodyId).deposit(key);
  if (!deposit) return null;
  const know = knowledge(state, loc.bodyId, deposit.region);
  return know.discovered.includes(deposit.id) ? { deposit, know } : null;
}

function depositNearRover(state: GameState, world: World, ctx: SurfaceCtx, key: SiteKey, range = 1): Result<{ d: SurfaceDeposit; know: RegionKnowledge }> {
  const found = surfaceDeposit(state, world, key);
  if (!found) return fail("Unknown deposit.");
  const wet = siteOnWater(world, ctx.bodyId, found.deposit);
  const v = vehicleOf(ctx.rover);
  if (wet && v !== "boat") return fail("That seam is under the sea: take the boat out to dredge it.");
  if (!wet && v === "boat") return fail("That deposit is on land: put the rover ashore to work it.");
  if (hexDistance(found.deposit, ctx.rover) > range) {
    const what = v === "boat" ? "Sail the boat" : "Drive the rover";
    return fail(range > 1 ? `${what} within ${range} hexes of the deposit first.` : `${what} next to the deposit first.`);
  }
  return ok({ d: found.deposit, know: found.know });
}

/**
 * A seam up in the mountains (AW-211): the drill rig has to stand on it, so without all-terrain treads
 * the rover can't work it (it can still take core samples from the foothills). Null when it can.
 */
export function mountainBlocker(state: GameState, world: World, bodyId: string, d: { x: number; y: number }): string | null {
  if (effectiveStats(state).roverCanClimb) return null;
  if (world.surface(bodyId).terrainAt(d.x, d.y) !== Terrain.mountain) return null;
  return "The seam is up in the mountains: the rover needs all-terrain treads to get the drill rig onto it.";
}

/** How close the rover must be to prospect (Assayer: two hexes). Drilling always needs it adjacent. */
export function prospectRange(state: GameState): number {
  return hasPerk(state, "assayer") ? 2 : 1;
}

export function remainingTonnes(know: RegionKnowledge, d: Deposit): number {
  return Math.max(0, d.tonnes - (know.extracted[d.id] ?? 0));
}

export function prospect(state: GameState, world: World, key: SiteKey): Result<SurfaceDeposit> {
  const ctx = surfaceCtx(state, world);
  if (!ctx.ok) return ctx;
  const found = depositNearRover(state, world, ctx.value, key, prospectRange(state));
  if (!found.ok) return found;
  const { d, know } = found.value;
  const { rover } = ctx.value;
  if (know.prospected.includes(d.id)) return ok(d);
  if (rover.disabled) return fail("The rover is disabled. Recall it with the ship.");
  const safe = guardJob(state, world, PROSPECT_ENERGY, "taking core samples");
  if (!safe.ok) return safe;
  useSpareCells(state, rover, PROSPECT_ENERGY);
  if (rover.energy < PROSPECT_ENERGY) return fail("Not enough rover energy to take core samples.");
  rover.energy -= PROSPECT_ENERGY;
  advanceTime(state, PROSPECT_MINUTES * SHIFT_FACTOR * (hasPerk(state, "assayer") ? 0.5 : 1));
  creatureWatch(state, world, PROSPECT_MINUTES * SHIFT_FACTOR);
  know.prospected.push(d.id);
  awardXp(state, "science", 6);
  log(
    state,
    "discovery",
    `Core samples: ${COMMODITIES[d.commodity].name.toLowerCase()}, about ${Math.round(remainingTonnes(know, d))} t recoverable, ` +
      `${d.depthM} m down; the drill would bring up ${drillRate(state, d).toFixed(1)} t an hour.`,
  );
  return ok(d);
}

export interface DrillResult {
  tonnes: number;
  hours: number;
  depleted: boolean;
  roverFull: boolean;
  /** What interrupted the work, if anything (storm, quake, breakdown). */
  incident: string | null;
}

/** Set up (once) and extract until the rover is full, the deposit runs out, energy fails, or maxHours pass. */
export function drill(state: GameState, world: World, key: SiteKey, maxHours = Infinity): Result<DrillResult> {
  const ctx = surfaceCtx(state, world);
  if (!ctx.ok) return ctx;
  const found = depositNearRover(state, world, ctx.value, key);
  if (!found.ok) return found;
  const { d, know } = found.value;
  const { rover, bodyId } = ctx.value;
  const stats = effectiveStats(state);
  if (!know.prospected.includes(d.id)) return fail("Prospect the deposit before drilling.");
  if (d.depthM > stats.drillMaxDepthM) return fail(`The seam is ${d.depthM} m down; the drill reaches ${stats.drillMaxDepthM} m.`);
  const peak = mountainBlocker(state, world, bodyId, d);
  if (peak) return fail(peak);
  const remaining = remainingTonnes(know, d);
  if (remaining <= 0) return fail("This deposit is worked out.");
  const bed = vehicleCargoT(state, vehicleOf(rover));
  const room = bed - cargoTonnes(rover.cargo);
  if (rover.disabled) return fail("The rover is disabled. Recall it with the ship.");
  if (room <= 0.05) return fail(vehicleOf(rover) === "boat" ? "The boat's hold is full." : "The rover's cargo bed is full.");

  // Safe range (AW-237): the drill stops short of the energy the trip home needs.
  const reserve = homeReserve(state, world);
  if (!know.drillSites.includes(d.id)) {
    const safe = guardJob(state, world, DRILL_SETUP_ENERGY, "setting up the drill rig");
    if (!safe.ok) return safe;
    useSpareCells(state, rover, DRILL_SETUP_ENERGY);
    if (rover.energy < DRILL_SETUP_ENERGY) return fail("Not enough energy to set up the drill rig.");
    rover.energy -= DRILL_SETUP_ENERGY;
    advanceTime(state, DRILL_SETUP_MINUTES * SHIFT_FACTOR);
    know.drillSites.push(d.id);
    awardXp(state, "engineering", 2);
  }

  const rate = drillRate(state, d);
  // Rich Veins: more ore per tonne of seam worked.
  const yieldMult = hasPerk(state, "rich-veins") ? 1.1 : 1;
  useSpareCells(state, rover, Math.min(remaining / rate, room / (rate * yieldMult), maxHours) * DRILL_ENERGY_PER_HOUR + reserve);
  let hours = Math.min(remaining / rate, room / (rate * yieldMult), maxHours, Math.max(0, rover.energy - reserve) / DRILL_ENERGY_PER_HOUR);
  if (hours <= 0.01) {
    return fail(reserve > 0 && rover.energy > 0.01 * DRILL_ENERGY_PER_HOUR ? `Safe range: the drill would leave too little to get home (the trip takes ${reserve.toFixed(1)}).` : "Not enough rover energy to run the drill.");
  }

  const { body } = world.body(bodyId);
  const crew = crewBonuses(state);
  const incident = planning.on ? null : withRng(state, (rng) => rollIncident(rng, body, hours, crew.incidentRate, crew.incidentHours));
  if (incident) hours *= incident.atFraction;

  const worked = Math.round(rate * hours * 10) / 10;
  // The engineer learns by running the rig (AW-349): every hour at the drill teaches a little.
  awardXp(state, "engineering", ENGINEERING_XP_PER_DRILL_HOUR * hours);
  const tonnes = Math.round(worked * yieldMult * 10) / 10;
  addCargo(rover.cargo, d.commodity, tonnes, bed);
  know.extracted[d.id] = (know.extracted[d.id] ?? 0) + worked;
  rover.energy -= hours * DRILL_ENERGY_PER_HOUR;
  state.stats.tonnesMined += tonnes;
  advanceTime(state, hours * HOUR * SHIFT_FACTOR);
  creatureWatch(state, world, hours * HOUR * SHIFT_FACTOR);
  log(state, "info", `${vehicleOf(rover) === "boat" ? "Dredged" : "Drilled"} ${tonnes} t of ${COMMODITIES[d.commodity].name.toLowerCase()} in ${formatDuration(hours * HOUR * SHIFT_FACTOR)}.`);

  const where = placeName(world, bodyId, state);
  if (tonnes > 0) recordFind(state, "mineral", d.commodity, where, COMMODITIES[d.commodity].name);
  const fortune = hasPerk(state, "fortune-favors");
  // The Covenant elders' plicite world (AW-338): the cores come up strange there, and the folded kind most often.
  const lead = d.commodity === "plicite" ? plicitLeadBoost(state, world, bodyId) : 1;
  let gem = withRng(state, (rng) => rollMineralSpecimen(rng, d.commodity, hours, (fortune ? 2 : 1) * lead));
  if (gem && lead > 1 && gem.id !== "folded-plicite" && withRng(state, (rng) => rng.chance(0.5))) gem = MINERAL_SPECIMENS.find((g) => g.id === "folded-plicite") ?? gem;
  if (gem) foundMineralSpecimen(state, gem, where);

  if (incident) {
    rover.energy = Math.max(0, rover.energy - incident.energy);
    const loc = state.location as Extract<GameState["location"], { kind: "surface" }>;
    if (hasPerk(state, "jury-rig") && !loc.juryRigUsed) {
      loc.juryRigUsed = true;
      log(state, "warning", `${incident.text} The engineer jury-rigged it on the spot: no time lost.`);
    } else {
      advanceTime(state, incident.lostHours * HOUR);
      log(state, "warning", `${incident.text} Lost ${formatDuration(incident.lostHours * HOUR)}.`);
    }
    awardXp(state, "engineering", 3);
    awardXp(state, "medical", 6);
    // Sometimes someone on the field team gets hurt (AW-214).
    if (withRng(state, (rng) => rng.chance(INCIDENT_INJURY[incident.kind]))) {
      injureCrew(state, { stations: ["engineering", "science"], cause: INCIDENT_CAUSE[incident.kind] });
    }
    cheerAll(state, -1);
    cheerStation(state, "engineering", -2);
    cheerStation(state, "medical", -1);
    // Fortune Favors: sometimes the trouble turns something up.
    if (fortune) {
      const lucky = withRng(state, (rng) => (rng.chance(0.25) ? rollMineralSpecimen(rng, d.commodity, hours, 100) : null));
      if (lucky) foundMineralSpecimen(state, lucky, where);
    }
  }
  return ok({
    tonnes,
    hours,
    depleted: remainingTonnes(know, d) <= 0.05,
    roverFull: bed - cargoTonnes(rover.cargo) <= 0.05,
    incident: incident?.text ?? null,
  });
}

/** "Juniper IV (the Meadow)" */
export function placeName(world: World, bodyId: string, state?: Pick<GameState, "nicknames">): string {
  const { body } = world.body(bodyId);
  const nick = state ? bodyNickname(state, body) : body.nickname;
  return nick ? `${body.name} (${nick})` : body.name;
}

interface Incident {
  kind: "breakdown" | "storm" | "quake";
  text: string;
  /** Fraction of the planned drilling done before the interruption. */
  atFraction: number;
  lostHours: number;
  energy: number;
}

/** Chance an incident hurts someone on the field team, and how the roster describes it (AW-214). */
export const INCIDENT_INJURY: Record<Incident["kind"], number> = { breakdown: 0.08, storm: 0.12, quake: 0.2 };
const INCIDENT_CAUSE: Record<Incident["kind"], string> = { breakdown: "caught in the drill rig", storm: "hurt in a storm", quake: "hurt in a quake" };

/** Storms, quakes and breakdowns, more likely on wilder worlds and over longer shifts. */
function rollIncident(rng: Rng, body: Body, hours: number, rateMult = 1, hoursMult = 1): Incident | null {
  const perHour = (INCIDENT_BASE_PER_HOUR + 0.004 * body.weather + 0.006 * body.tectonics) * rateMult;
  if (rng.next() >= 1 - Math.exp(-perHour * hours)) return null;
  const kind = rng.weighted([
    ["breakdown", INCIDENT_BASE_PER_HOUR],
    ["storm", 0.004 * body.weather],
    ["quake", 0.006 * body.tectonics],
  ] as const);
  const atFraction = rng.range(0.15, 0.9);
  const incident = pickIncident(rng, kind, atFraction);
  return { ...incident, kind, lostHours: incident.lostHours * hoursMult };
}

/** What each kind of incident says in the journal (the sound of it keys off these: AW-285). */
export const INCIDENT_TEXT: Record<Incident["kind"], string> = {
  storm: "A storm rolled over the drill site; the crew sealed up and waited it out.",
  quake: "A quake shook the rig loose and the bore had to be re-seated.",
  breakdown: "The drill head jammed and the crew spent a shift freeing it.",
};

/** Which incident a journal line reports, if any. */
export function incidentKindOf(text: string): Incident["kind"] | null {
  for (const [kind, t] of Object.entries(INCIDENT_TEXT) as [Incident["kind"], string][]) if (text.startsWith(t)) return kind;
  return null;
}

function pickIncident(rng: Rng, kind: Incident["kind"], atFraction: number): Omit<Incident, "kind"> {
  switch (kind) {
    case "storm":
      return {
        text: INCIDENT_TEXT.storm,
        atFraction,
        lostHours: rng.range(6, 30),
        energy: rng.range(5, 15),
      };
    case "quake":
      return {
        text: INCIDENT_TEXT.quake,
        atFraction,
        lostHours: rng.range(4, 14),
        energy: rng.range(10, 25),
      };
    default:
      return {
        text: INCIDENT_TEXT.breakdown,
        atFraction,
        lostHours: rng.range(3, 12),
        energy: rng.range(5, 12),
      };
  }
}

export const SAMPLE_MINUTES = 90;
export const SAMPLE_ENERGY = 3;

/** A spotted flora site, by key, with its region's knowledge. */
export function surfaceFlora(state: GameState, world: World, key: SiteKey): { site: SurfaceFlora; know: RegionKnowledge } | null {
  const loc = state.location;
  if (loc.kind !== "surface") return null;
  const site = world.surface(loc.bodyId).floraSite(key);
  if (!site) return null;
  const know = knowledge(state, loc.bodyId, site.region);
  return know.floraFound.includes(site.id) ? { site, know } : null;
}

/** Take a living sample from a flora site next to the rover. */
export function collectSample(state: GameState, world: World, key: SiteKey): Result<SurfaceFlora> {
  const ctx = surfaceCtx(state, world);
  if (!ctx.ok) return ctx;
  const { rover, bodyId } = ctx.value;
  const found = surfaceFlora(state, world, key);
  if (!found) return fail("Unknown flora site.");
  const { site, know } = found;
  if (know.floraSampled.includes(site.id)) return fail("Already sampled here.");
  const wet = siteOnWater(world, bodyId, site);
  if (wet && vehicleOf(rover) !== "boat") return fail("That's sea life: take the boat out to sample it.");
  if (!wet && vehicleOf(rover) === "boat") return fail("Those grow ashore: put the rover ashore to sample them.");
  if (hexDistance(site, rover) > 1) return fail(wet ? "Sail the boat next to it first." : "Drive the rover next to the plants first.");
  // Room in the cases, and in the ship's racks for when it's home (AW-269).
  const noRoom = specimenRoomBlocker(state, rover, 1);
  if (noRoom) return fail(noRoom);
  if (rover.disabled) return fail("The rover is disabled. Recall it with the ship.");
  const safe = guardJob(state, world, SAMPLE_ENERGY, "sampling");
  if (!safe.ok) return safe;
  useSpareCells(state, rover, SAMPLE_ENERGY);
  if (rover.energy < SAMPLE_ENERGY) return fail("Not enough rover energy to run the sample kit.");
  rover.energy -= SAMPLE_ENERGY;
  advanceTime(state, SAMPLE_MINUTES * SHIFT_FACTOR);
  creatureWatch(state, world, SAMPLE_MINUTES * SHIFT_FACTOR);
  rover.specimens ??= {};
  const specimen = specimenKey(bodyId, site.species);
  // Careful Hands: two samples from one site, if the cases have room.
  const count = hasPerk(state, "careful-hands") && specimenRoomBlocker(state, rover, 2) === null ? 2 : 1;
  rover.specimens[specimen] = (rover.specimens[specimen] ?? 0) + count;
  state.stats.specimens = (state.stats.specimens ?? 0) + count;
  know.floraSampled.push(site.id);
  log(state, "discovery", count === 2 ? `Collected two living samples of ${site.species}.` : `Collected a living sample of ${site.species}.`);
  awardXp(state, "medical", 5);
  awardXp(state, "science", 2);
  cheerStation(state, "medical", 1);
  const entry = FLORA_BY_NAME.get(site.species);
  if (entry) recordFind(state, "flora", entry.id, placeName(world, bodyId, state), entry.name);
  return ok(site);
}

/** Drive-free: the rover must already be at (or next to) the ship. Unloads, recharges, stows. */
export function stowRover(state: GameState, world: World): Result<Unloading> {
  const ctx = surfaceCtx(state, world);
  if (!ctx.ok) return ctx;
  const { rover } = ctx.value;
  const loc = state.location as Extract<GameState["location"], { kind: "surface" }>;
  if (hexDistance(rover, shipTile(state, world)) > 1) {
    return fail(vehicleOf(rover) === "boat" ? "Sail the boat back to the ship first." : "Drive the rover back to the ship first.");
  }
  if (loc.parkedBoat) {
    // The rover came home overland and left the boat moored: the ship hops out for it (AW-371).
    const why = fetchBoatBlocker(state);
    if (why) return fail(why);
    state.ship.fuel -= RECALL_FUEL;
    advanceTime(state, RECALL_MINUTES);
    log(state, "travel", "Hopped the ship out to the moored boat and winched it aboard, then set down by the rover again.");
  }
  return ok(unloadAll(state));
}

/** Why the ship can't hop out for a boat left moored offshore (null if it can, or there's none to fetch). */
export function fetchBoatBlocker(state: GameState): string | null {
  const loc = state.location;
  if (loc.kind !== "surface" || !loc.parkedBoat) return null;
  if (state.ship.fuel < RECALL_FUEL) {
    return `The boat is moored offshore, and fetching it with the ship takes ${RECALL_FUEL} fuel. Drive the rover back aboard and sail it home instead.`;
  }
  return null;
}

/** What stowing the vehicles moved: tonnes of cargo, and living samples into the racks (AW-353). */
export interface Unloading {
  unloaded: number;
  jettisoned: number;
  samples: number;
  samplesReleased: number;
}

/** The captain's line for a stowing: ore and samples both, or that there was nothing aboard (AW-353). */
export function unloadingText(u: Unloading): string {
  const parts: string[] = [];
  if (u.unloaded >= 0.05) parts.push(`${u.unloaded.toFixed(1)} t into the hold`);
  if (u.samples > 0) parts.push(`${u.samples} sample${u.samples === 1 ? "" : "s"} into the racks`);
  let text = parts.length ? `Unloaded ${parts.join(" and ")}.` : "Vehicle stowed. It carried nothing back.";
  if (u.jettisoned > 0.05) text += ` ${u.jettisoned.toFixed(1)} t left behind: hold full.`;
  if (u.samplesReleased > 0) text += ` ${u.samplesReleased} sample${u.samplesReleased === 1 ? "" : "s"} released: the racks are full.`;
  return text;
}

/** Unload, stow and plug in every vehicle that's out (the boat and the rover on its deck, or the rover). */
function unloadAll(state: GameState): Unloading {
  const loc = state.location as Extract<GameState["location"], { kind: "surface" }>;
  const vehicles = [loc.rover, loc.roverAboard, loc.parkedBoat].filter((v): v is RoverState => !!v);
  const capacity = effectiveStats(state).cargoCapacityT;
  let unloaded = 0;
  let jettisoned = 0;
  let lostSamples = 0;
  let samples = 0;
  state.ship.specimens ??= {};
  for (const v of vehicles) {
    for (const [id, tonnes] of Object.entries(v.cargo) as [CommodityId, number][]) {
      const added = addCargo(state.ship.cargo, id, tonnes, capacity);
      unloaded += added;
      jettisoned += tonnes - added;
    }
    for (const [key, n] of Object.entries(v.specimens ?? {})) {
      const room = shipSpecimenSlots(state) - specimenCount(state.ship.specimens);
      const moved = Math.min(room, n);
      if (moved > 0) state.ship.specimens[key] = (state.ship.specimens[key] ?? 0) + moved;
      samples += Math.max(0, moved);
      lostSamples += n - Math.max(0, moved);
    }
    if (vehicleOf(v) === "boat") state.ship.boatEnergy = v.energy;
    else state.ship.roverEnergy = v.energy;
  }
  if (lostSamples > 0) log(state, "warning", `The containment racks are full. ${lostSamples} sample(s) had to be released.`);
  advanceTime(state, ROVER_STOW_MINUTES);
  loc.rover = null;
  loc.roverAboard = undefined;
  loc.parkedBoat = undefined;
  if (jettisoned > 0.05) log(state, "warning", `The hold is full. ${jettisoned.toFixed(1)} t of ore left on the ground.`);
  return { unloaded, jettisoned, samples, samplesReleased: lostSamples };
}

/** Move the vehicle's living samples into the ship's racks (as far as they'll go). Returns how many moved. */
function handOverSamples(state: GameState, v: RoverState): number {
  let moved = 0;
  state.ship.specimens ??= {};
  for (const [key, n] of Object.entries(v.specimens ?? {})) {
    const room = shipSpecimenSlots(state) - specimenCount(state.ship.specimens);
    const take = Math.min(room, n);
    if (take <= 0) continue;
    state.ship.specimens[key] = (state.ship.specimens[key] ?? 0) + take;
    v.specimens![key] = n - take;
    if (v.specimens![key] === 0) delete v.specimens![key];
    moved += take;
  }
  return moved;
}

/** Whether the vehicle beside the ship has samples to hand over (AW-269: Recharge drops them off). */
export function hasSamplesAboard(v: RoverState | null): boolean {
  return !!v && specimenCount(v.specimens) > 0;
}

/**
 * Plug the rover into the ship's reactor without stowing it: tops up the cells, takes time, and hands
 * the living samples over to the ship's racks (AW-269), so a sample run needn't stow the rover.
 */
export function rechargeRover(state: GameState, world: World): Result<{ hours: number; samples: number }> {
  const ctx = surfaceCtx(state, world);
  if (!ctx.ok) return ctx;
  const { rover } = ctx.value;
  if (hexDistance(rover, shipTile(state, world)) > 1) {
    return fail("Drive the rover back to the ship to recharge.");
  }
  const full = vehicleEnergyMax(state, vehicleOf(rover));
  const charged = rover.energy >= full - 0.5;
  if (charged && !hasSamplesAboard(rover)) return fail(vehicleOf(rover) === "boat" ? "The boat's cells are already full." : "The rover's cells are already full.");
  const samples = handOverSamples(state, rover);
  if (samples > 0) {
    advanceTime(state, SAMPLE_HANDOVER_MINUTES);
    log(state, "info", `Handed ${samples} living sample${samples === 1 ? "" : "s"} over to the ship's racks.`);
  }
  if (charged) return ok({ hours: 0, samples });
  const hours = (full - rover.energy) / roverChargePerHour(state);
  advanceTime(state, hours * HOUR);
  rover.energy = full;
  // The engineer patches the plating while the cells charge (AW-216).
  rover.hull = effectiveStats(state).roverHull;
  // The spare pack charges alongside (Long Shifts).
  if (hasPerk(state, "long-shifts")) rover.spareCells = true;
  return ok({ hours, samples });
}

/** Carrying the samples across to the racks during a recharge. */
export const SAMPLE_HANDOVER_MINUTES = 10;

/** Rescue a rover that can't make it home: the ship hops over and picks it up. */
export function recallRover(state: GameState, world: World): Result {
  const ctx = surfaceCtx(state, world);
  if (!ctx.ok) return ctx;
  const { rover } = ctx.value;
  if (state.ship.fuel < RECALL_FUEL) return fail("Not enough fuel to hop the ship over to the rover.");
  state.ship.fuel -= RECALL_FUEL;
  advanceTime(state, RECALL_MINUTES);
  const loc = state.location as Extract<GameState["location"], { kind: "surface" }>;
  if (vehicleOf(rover) === "boat" || loc.parkedBoat) {
    // The boat can't come ashore under its own power: the ship picks up everything and stows it.
    unloadAll(state);
    log(state, "warning", "Hopped the ship out to the boat and winched everything aboard. It cost fuel and three hours.");
    return ok(undefined);
  }
  const home = shipTile(state, world);
  rover.x = home.x;
  rover.y = home.y;
  const wrecked = rover.disabled;
  delete rover.disabled;
  rover.hull = effectiveStats(state).roverHull;
  log(
    state,
    "warning",
    wrecked
      ? "Hopped the ship over to the wrecked rover and winched it aboard. The engineer can get it driving, but its gear stays offline until the Intrepid's yard repairs it."
      : "Hopped the ship over to the rover and winched it aboard. It cost fuel and three hours.",
  );
  return ok(undefined);
}

/**
 * Saves from before seamless terrain stored rover/ship positions in the landing region's local
 * coordinates. Convert them to planet-wide coordinates (idempotent).
 */
export function migrateSurfaceCoords(state: GameState, world: World): void {
  const loc = state.location;
  if (loc.kind !== "surface" || loc.globalCoords) return;
  const surface = world.surface(loc.bodyId);
  const o = surface.origin(loc.region);
  loc.ship = loc.ship ? { x: loc.ship.x + o.x, y: loc.ship.y + o.y } : surface.landing(loc.region);
  if (loc.rover) {
    loc.rover.x += o.x;
    loc.rover.y += o.y;
  }
  loc.globalCoords = true;
}

// --- the Intrepid ------------------------------------------------------------------------

function atIntrepid(state: GameState): Result {
  return state.location.kind === "intrepid" ? ok(undefined) : fail("Only available while docked at the Intrepid.");
}

export function sell(state: GameState, id: CommodityId, tonnes?: number): Result<number> {
  const docked = atIntrepid(state);
  if (!docked.ok) return docked;
  return sellCargo(state, id, tonnes, 1);
}

/**
 * Sell from the hold at the Intrepid's prices times `rate` (an outpost's trading post pays a little less, AW-23).
 * The clan's cut, the crew's share and the payroll come out as at the Intrepid. Callers check where the ship is.
 */
export function sellCargo(state: GameState, id: CommodityId, tonnes: number | undefined, rate: number): Result<number> {
  const amount = removeCargo(state.ship.cargo, id, tonnes ?? Infinity);
  if (amount <= 0) return fail(`No ${COMMODITIES[id].name.toLowerCase()} aboard.`);
  // The captain's clan: Exchange sells a little better; the Diggers tithe precious metals.
  const mods = clanMods(state);
  const tithe = ["platinum", "plicite", "platinumConc"].includes(id) ? 1 - mods.tithe : 1;
  const credits = Math.round(sellCommodity(state.market, id, amount, hasPerk(state, "bulk-seller") ? 0.7 : 1) * crewBonuses(state).salePrice * mods.salePrice * tithe * rate);
  awardXp(state, "captain", credits / 500);
  state.credits += credits;
  state.stats.earned += credits;
  log(state, "trade", `Sold ${amount.toFixed(1)} t of ${COMMODITIES[id].name.toLowerCase()} for ${credits.toLocaleString()} cr.`);
  const bonus = payShare(state, credits);
  if (bonus > 0) {
    state.credits -= bonus;
    log(state, "trade", `Paid the crew ${bonus.toLocaleString()} cr as their share.`);
  }
  settlePayroll(state); // the crew gets paid out of the proceeds
  return ok(credits);
}

/** Tonnes of each commodity that active delivery contracts still need (kept back by sellAll). */
export function reservedCargo(state: GameState): Partial<Record<CommodityId, number>> {
  const out: Partial<Record<CommodityId, number>> = {};
  for (const c of state.contracts ?? []) {
    if (c.status !== "active" || c.kind !== "deliver" || !c.commodity) continue;
    out[c.commodity] = (out[c.commodity] ?? 0) + (c.tonnes ?? 0);
  }
  return out;
}

/**
 * Dump cargo from the hold: out of the airlock in space, onto the ground on a surface. For a hold
 * filled with the wrong ore, or to lighten the ship for a fold home. (At the Intrepid, sell it.)
 */
export function jettisonCargo(state: GameState, id: CommodityId, tonnes?: number): Result<number> {
  if (state.location.kind === "intrepid") return fail("Docked at the Intrepid: sell it instead.");
  const have = state.ship.cargo[id] ?? 0;
  const amount = Math.round(Math.min(have, tonnes ?? have) * 10) / 10;
  if (amount < 0.1) return fail("Nothing to jettison.");
  removeCargo(state.ship.cargo, id, amount);
  advanceTime(state, 20);
  log(state, "warning", `Jettisoned ${amount} t of ${COMMODITIES[id].name.toLowerCase()}${state.location.kind === "surface" ? " onto the ground" : " out of the airlock"}.`);
  return ok(amount);
}

/** How much of a commodity can be sold without dipping into tonnage held for contracts. */
export function sellableTonnes(state: GameState, id: CommodityId): number {
  // Concentrate (AW-18) covers whatever a delivery still needs after the raw ore.
  if (isConcentrate(id)) {
    const ore = CONC_SOURCE[id];
    const short = Math.max(0, (reservedCargo(state)[ore] ?? 0) - (state.ship.cargo[ore] ?? 0));
    return Math.max(0, (state.ship.cargo[id] ?? 0) - short / CONC_RATIO);
  }
  return Math.max(0, (state.ship.cargo[id] ?? 0) - (reservedCargo(state)[id] ?? 0));
}

/** Sell the hold, keeping back whatever active delivery contracts need. */
export function sellAll(state: GameState): Result<number> {
  let total = 0;
  let held = 0;
  for (const id of Object.keys(state.ship.cargo) as CommodityId[]) {
    const amount = sellableTonnes(state, id);
    held += (state.ship.cargo[id] ?? 0) - amount;
    if (amount <= 0.05) continue;
    const r = sell(state, id, amount);
    if (r.ok) total += r.value;
  }
  if (held > 0.05) log(state, "trade", `Kept ${held.toFixed(1)} t aboard for your delivery contracts.`);
  if (total > 0) return ok(total);
  return fail(held > 0.05 ? "Everything aboard is held for delivery contracts. Turn them in under Jobs." : "The hold is empty.");
}

export const SPECIMEN_PRICE = 300;
export const NEW_SPECIES_BONUS = 900;

/** What the Lyceum pays per specimen under this key ("bodyId|species"): floating life is prized (priceMult), and the comms crew's bonus applies. */
export function specimenUnitPrice(state: GameState, key: string): number {
  const species = key.split("|")[1] ?? "";
  // Creatures (AW-215) fetch more than plants, the dangerous ones most of all.
  const priceMult = FLORA_BY_NAME.get(species)?.priceMult ?? CREATURES_BY_NAME.get(species)?.priceMult ?? 1;
  return SPECIMEN_PRICE * priceMult * crewBonuses(state).specimenPrice * effectiveStats(state).specimenPriceMult * clanMods(state).specimenPrice;
}

/** Sell specimens to the Lyceum, keeping any that an active contract still needs. */
/**
 * Sell specimens to the Lyceum. With no keys, sells everything that isn't spoken for (samples a
 * contract needs, and those a tracked research project needs). With keys ("body|species"), sells
 * just those racks: the captain's explicit choice, so research holds don't apply, but contracts do.
 */
export function sellSpecimens(state: GameState, keys?: readonly string[]): Result<number> {
  const docked = atIntrepid(state);
  if (!docked.ok) return docked;
  const holds = specimenHolds(state);
  let total = 0;
  let sold = 0;
  const specimens = state.ship.specimens ?? {};
  const fromBodies: string[] = [];
  for (const [key, have] of Object.entries(specimens)) {
    if (keys && !keys.includes(key)) continue;
    const hold = holds.get(key);
    if (hold?.contract) continue;
    const n = have - (keys ? 0 : (hold?.research ?? 0));
    if (n <= 0) continue;
    // The Lyceum pays a bonus for the first specimen of each species, wherever it came from.
    const species = key.split("|")[1] ?? key;
    const bonus = state.catalogedSpecies.includes(species) ? 0 : NEW_SPECIES_BONUS;
    if (bonus) state.catalogedSpecies.push(species);
    total += Math.round(n * specimenUnitPrice(state, key)) + bonus;
    awardXp(state, "medical", n);
    sold += n;
    fromBodies.push(key.split("|")[0] ?? "");
    if (have - n <= 0) delete specimens[key];
    else specimens[key] = have - n;
  }
  if (sold === 0) return fail("No specimens to sell (samples kept for contracts and tracked research stay aboard).");
  state.credits += total;
  state.stats.earned += total;
  settlePayroll(state);
  aliensOnSpecimens(state, worldFor(state.seed, state.worldGen ?? 1), fromBodies);
  log(state, "trade", `The Lyceum bought ${sold} specimen(s) for ${total.toLocaleString()} cr.`);
  return ok(total);
}

export function buyFuel(state: GameState, units: number): Result<number> {
  const docked = atIntrepid(state);
  if (!docked.ok) return docked;
  const room = effectiveStats(state).fuelCapacity - state.ship.fuel;
  const price = fuelPriceFor(state);
  const affordable = Math.floor(state.credits / price);
  const n = Math.min(Math.floor(units), Math.floor(room), affordable);
  if (n <= 0) return fail(room < 1 ? "Tanks are full." : "You can't afford any fuel.");
  state.ship.fuel += n;
  state.credits -= n * price;
  log(state, "trade", `Bought ${n} units of plicite fuel at ${price} cr.`);
  return ok(n);
}

/** The Exchange will advance fuel against the note, at a markup, until the balance hits this. */
export const FUEL_CREDIT_LIMIT = 90_000;
export const FUEL_CREDIT_MARKUP = 1.15;

/** How far the Exchange will let the note run for fuel (Credit Line: +50%). */
export function fuelCreditLimit(state: GameState): number {
  return FUEL_CREDIT_LIMIT * (hasPerk(state, "credit-line") ? 1.5 : 1);
}

/** Units of fuel the Exchange would still advance on credit right now. */
export function fuelCreditAvailable(state: GameState): number {
  const price = fuelPriceFor(state) * FUEL_CREDIT_MARKUP;
  const room = effectiveStats(state).fuelCapacity - state.ship.fuel;
  const withinLimit = Math.floor((fuelCreditLimit(state) - state.loan.balance) / price);
  // Lifeline: whatever the limit, the Exchange tops the tanks up to enough for a short trip.
  const lifeline = Math.max(0, Math.floor(LIFELINE_FUEL - state.ship.fuel));
  return Math.max(0, Math.min(Math.floor(room), Math.max(withinLimit, lifeline)));
}

/** True when the note's credit limit is used up, so only the lifeline (if that) is on offer. */
export function fuelCreditPastLimit(state: GameState): boolean {
  const price = fuelPriceFor(state) * FUEL_CREDIT_MARKUP;
  return Math.floor((fuelCreditLimit(state) - state.loan.balance) / price) < 1;
}

/** The Exchange never leaves a captain grounded: it will always advance fuel up to this much in the tanks. */
export const LIFELINE_FUEL = 20;

/** Buy fuel on the Exchange's tab: no credits needed, but it's added to the loan with a markup. */
export function buyFuelOnCredit(state: GameState, units: number): Result<number> {
  const docked = atIntrepid(state);
  if (!docked.ok) return docked;
  const n = Math.min(Math.floor(units), fuelCreditAvailable(state));
  if (n <= 0) return fail(state.loan.balance >= fuelCreditLimit(state) ? "The Exchange won't extend any more credit." : "Tanks are full.");
  const cost = Math.round(n * fuelPriceFor(state) * FUEL_CREDIT_MARKUP);
  state.ship.fuel += n;
  chargeToNote(state, cost);
  log(state, "warning", `The Exchange advanced ${n} units of fuel against your note: +${cost.toLocaleString()} cr owed.`);
  return ok(n);
}

/** Add a charge to the Exchange note. A note that was paid off restarts its installment schedule from today. */
function chargeToNote(state: GameState, amount: number): void {
  if (state.loan.balance <= 0) state.loan.nextDue = state.time + state.loan.intervalDays * DAY;
  state.loan.balance += amount;
}

// --- stranded ----------------------------------------------------------------------------

/**
 * Fuel to reach the nearest place to refuel (AW-295): the Intrepid, or a friendly outpost in reach where the
 * captain can buy enough to go on home. 0 when docked. See haven.ts.
 */
export function fuelToGetHome(state: GameState, world: World): number {
  // The nearest place to refuel, not always the Intrepid: a friendly outpost in reach counts (AW-295).
  return nearestHaven(state, world).fuel;
}

/** Fixed charge for sending a tender out, plus this much per light-year to reach you. */
export const RESCUE_FEE = 2_000;
export const RESCUE_FEE_PER_LY = 300;
/** Rescue fuel is priced well above the Market's. */
export const RESCUE_FUEL_MARKUP = 1.5;

export interface RescueQuote {
  /** Fuel the tender brings: enough to get home, with a little margin. */
  fuel: number;
  /** Added to the Exchange note. */
  cost: number;
  /** Days to wait for the tender. */
  days: number;
}

/** What a distress call would cost, or null if the ship can still get home on its own. */
export function rescueQuote(state: GameState, world: World): RescueQuote | null {
  const loc = state.location;
  if (loc.kind === "intrepid") return null;
  const need = fuelToGetHome(state, world);
  if (state.ship.fuel >= need) return null;
  const room = effectiveStats(state).fuelCapacity - state.ship.fuel;
  const fuel = Math.max(1, Math.min(Math.floor(room), Math.ceil(need - state.ship.fuel + 2)));
  const ly = distanceLy(world.galaxy, currentSystemId(state), "intrepid");
  // Distress Net: the comms officer raises a tender sooner and haggles the bill down.
  const net = hasPerk(state, "distress-net");
  return {
    fuel,
    cost: Math.round(((fuel * fuelPriceFor(state) * RESCUE_FUEL_MARKUP + RESCUE_FEE + RESCUE_FEE_PER_LY * ly) * (net ? 0.75 : 1)) / 10) * 10,
    days: Math.max(1, Math.round((3 + ly) * (net ? 0.5 : 1))),
  };
}

/**
 * Out of fuel and out of luck: the Exchange sends a tender with enough plicite to get home and
 * adds the bill to your note. It's expensive and slow, but nobody is left out there.
 */
export function callForRescue(state: GameState, world: World): Result<RescueQuote> {
  if (isOutlaw(state)) return fail("The Exchange won't send a tender for an outlaw. Call the Freebooters, or turn yourself in to Helm.");
  const quote = rescueQuote(state, world);
  if (!quote) return fail("You have the fuel to get home. Save the distress call for when you need it.");
  advanceTime(state, quote.days * DAY);
  state.ship.fuel += quote.fuel;
  const helmPays = helmCoversRescue(state);
  cheerAll(state, -8);
  if (!helmPays) chargeToNote(state, quote.cost);
  log(
    state,
    "warning",
    `An Exchange tender answered the distress call after ${quote.days} days and pumped ${quote.fuel} units of plicite aboard. ` +
      (helmPays ? "Helm's fund paid the bill." : `${quote.cost.toLocaleString()} cr added to your note.`),
  );
  return ok({ ...quote, cost: helmPays ? 0 : quote.cost });
}

// --- the yard: work that runs in parallel while docked -------------------------------------

/** Waits the one-click departure can sit out (a refit, the yard), as opposed to hard blockers. */
export function isWaitBlocker(b: string): boolean {
  return b.startsWith("Fold drive refit") || b.startsWith("Yard work in progress");
}

/** When the last yard job (installs, Lyceum courses) finishes; now if nothing is pending. */
export function yardReadyAt(state: GameState): number {
  return Math.max(state.time, ...(state.yard ?? []).map((j) => j.readyAt));
}

/** The ship can leave the Intrepid when the drive's refit and every yard job are done. */
export function departureReadyAt(state: GameState): number {
  const docked = state.location.kind === "intrepid";
  return Math.max(state.foldReadyAt, docked ? yardReadyAt(state) : state.time);
}

/** Finish yard jobs whose time has come. Called as time passes. */
export function tickYard(state: GameState): void {
  if (!state.yard || state.yard.length === 0) return;
  const done = state.yard.filter((j) => j.readyAt <= state.time);
  if (done.length === 0) return;
  state.yard = state.yard.filter((j) => j.readyAt > state.time);
  for (const job of done) {
    if (job.kind === "install" && job.upgradeId) {
      if (!state.ship.upgrades.includes(job.upgradeId)) state.ship.upgrades.push(job.upgradeId);
      log(state, "trade", `The yard finished installing the ${job.label}.`);
      if (PROBE_GEAR.has(job.upgradeId)) {
        const n = fillProbeRacks(state);
        if (n > 0) log(state, "trade", `The Lyceum loaded ${n} probe${n === 1 ? "" : "s"} into the racks, ready to launch.`);
      }
    } else if (job.kind === "retrain" && job.station) {
      finishRetraining(state, job.station);
    } else if (job.kind === "repair") {
      finishRepairs(state);
    }
  }
}

/** Yard crews at the Intrepid will scrub the drive around the clock, for a price per day saved. */
export const REFIT_RUSH_CR_PER_DAY = 300;

export function rushRefitCost(state: GameState, days: number): number {
  const left = Math.max(0, state.foldReadyAt - state.time) / DAY;
  return Math.round(Math.min(days, left) * REFIT_RUSH_CR_PER_DAY);
}

/** Pay the Intrepid's yard crews to cut the fold-drive refit short (docked only). */
export function rushRefit(state: GameState, days: number): Result<{ days: number; cost: number }> {
  const docked = atIntrepid(state);
  if (!docked.ok) return docked;
  const left = Math.max(0, state.foldReadyAt - state.time) / DAY;
  if (left <= 0) return fail("The drive is already refitted.");
  const saved = Math.min(days, left);
  const cost = rushRefitCost(state, saved);
  if (state.credits < cost) return fail(`Rush crews want ${cost.toLocaleString()} cr.`);
  state.credits -= cost;
  state.foldReadyAt -= saved * DAY;
  log(state, "trade", `Paid the yard ${cost.toLocaleString()} cr to rush the refit: ${formatDuration(saved * DAY)} sooner.`);
  return ok({ days: saved, cost });
}

/** Yard time to fit any upgrade. */
export const UPGRADE_INSTALL_DAYS = 2;

/** The gear the yard shows: everything still sold, plus retired gear this ship already carries. */
export function yardUpgrades(state: GameState): readonly Upgrade[] {
  return UPGRADES.filter((u) => (!u.retired && !u.denOnly) || state.ship.upgrades.includes(u.id));
}

/**
 * Where a piece of gear stands for the Shipyard's filter (AW-231):
 * - equipped: installed, built into the hull, or being fitted;
 * - incompatible: this hull can't take it;
 * - purchasable: it fits and you can buy it now;
 * - short: it fits and nothing else stands in the way, but you can't afford it;
 * - locked: something else stands in the way (research, a prerequisite, the clan, retired gear).
 */
export type YardStatus = "equipped" | "incompatible" | "purchasable" | "short" | "locked";

export function yardStatus(state: GameState, upgradeId: string): YardStatus {
  const upgrade = UPGRADES_BY_ID.get(upgradeId);
  if (!upgrade) return "locked";
  if (hasFitted(state.ship, upgradeId) || (state.yard ?? []).some((j) => j.kind === "install" && j.upgradeId === upgradeId)) return "equipped";
  if (fitBlocker(hullOf(state.ship), upgradeId)) return "incompatible";
  if (upgrade.retired || !upgradeUnlocked(state, upgradeId) || clanRefuses(state, upgrade.vendor)) return "locked";
  const queued = (id: string) => hasFitted(state.ship, id) || (state.yard ?? []).some((j) => j.upgradeId === id);
  if (upgrade.requires && !queued(upgrade.requires)) return "locked";
  return state.credits < upgradePriceFor(state, upgrade.vendor, upgrade.price) ? "short" : "purchasable";
}

export function buyUpgrade(state: GameState, upgradeId: string): Result {
  const docked = atIntrepid(state);
  if (!docked.ok) return docked;
  const upgrade = UPGRADES_BY_ID.get(upgradeId);
  if (!upgrade) return fail("Unknown upgrade.");
  if (hasFitted(state.ship, upgradeId)) return fail(hullOf(state.ship).builtIn.includes(upgradeId) ? "Built into this hull." : "Already installed.");
  if (upgrade.retired) return fail(upgrade.retired);
  // Ship classes (AW-103): not every frame takes every fitting.
  const fit = fitBlocker(hullOf(state.ship), upgradeId);
  if (fit) return fail(fit);
  // The top tier of each kind of gear waits on a research project (AW-15).
  const gate = researchFor(upgradeId);
  if (gate && !upgradeUnlocked(state, upgradeId)) return fail(`Needs research first: "${gate.name}" (${CLAN_NAMES[gate.clan]}).`);
  const queued = (id: string) => hasFitted(state.ship, id) || (state.yard ?? []).some((j) => j.upgradeId === id);
  if (upgrade.requires && !queued(upgrade.requires)) {
    return fail(`Requires ${UPGRADES_BY_ID.get(upgrade.requires)?.name ?? upgrade.requires} first.`);
  }
  if (clanRefuses(state, upgrade.vendor)) return fail(`${CLAN_NAMES[upgrade.vendor]} won't sell to you. Mend things with them first.`);
  const price = upgradePriceFor(state, upgrade.vendor, upgrade.price);
  if (state.credits < price) return fail(`Costs ${price.toLocaleString()} cr.`);
  if ((state.yard ?? []).some((j) => j.upgradeId === upgradeId)) return fail("Already being installed.");
  state.credits -= price;
  changeRep(state, upgrade.vendor, Math.min(5, upgrade.price / 10_000), `Bought the ${upgrade.name}`);
  // One yard bay: installs queue behind each other, but run alongside Lyceum courses and the refit.
  const installs = (state.yard ?? []).filter((j) => j.kind === "install");
  const start = Math.max(state.time, ...installs.map((j) => j.readyAt));
  state.yard = [...(state.yard ?? []), { kind: "install", label: upgrade.name, upgradeId, readyAt: start + UPGRADE_INSTALL_DAYS * DAY }];
  bondClan(state, upgrade.vendor, 2);
  log(state, "trade", `Ordered ${upgrade.name}. The yard will have it fitted in ${formatDuration(start + UPGRADE_INSTALL_DAYS * DAY - state.time)}.`);
  if (upgradeId === "deepFieldArray" && state.deepKnown?.anomaly !== "known") log(state, "discovery", EMERGENCE_NOTE);
  return ok(undefined);
}

export function payLoan(state: GameState, amount: number): Result<number> {
  // Docked, or (an outlaw) hailing the Exchange from outside (AW-297).
  const docked = offIntrepid(state) ? ok(undefined) : atIntrepid(state);
  if (!docked.ok) return docked;
  const pay = Math.min(Math.floor(amount), state.credits, state.loan.balance);
  if (pay <= 0) return fail(state.loan.balance <= 0 ? "Nothing owed." : "No credits to pay with.");
  state.credits -= pay;
  state.stats.loanPaid = (state.stats.loanPaid ?? 0) + pay;
  state.loan.balance -= pay;
  // Counts toward upcoming installments, so the next auto-debit draws on it first.
  state.loan.prepaid = (state.loan.prepaid ?? 0) + pay;
  log(state, "trade", `Paid ${pay.toLocaleString()} cr toward the Exchange note. Balance: ${state.loan.balance.toLocaleString()} cr.`);
  return ok(pay);
}

/** Let time pass: waiting for the fold drive, for research, or for prices to recover. */
export function wait(state: GameState, minutes: number): Result {
  if (state.location.kind === "surface" && state.location.rover) return fail("Stow the rover before waiting.");
  advanceTime(state, Math.max(0, minutes));
  return ok(undefined);
}

/** Plicite fuel price for this captain (their clan may get it cheaper). */
export function fuelPriceFor(state: GameState): number {
  return Math.round(fuelPrice(state.market) * clanMods(state).fuelPrice);
}

/** Why specimens in a rack are being kept: all of them for a contract, or a count for tracked research. */
export interface SpecimenHold {
  contract: boolean;
  research: number;
  projects: string[];
}

/** Racks ("body|species") that are spoken for, so "sell all" leaves them aboard. */
export function specimenHolds(state: GameState): Map<string, SpecimenHold> {
  const out = new Map<string, SpecimenHold>();
  const get = (key: string) => {
    let h = out.get(key);
    if (!h) out.set(key, (h = { contract: false, research: 0, projects: [] }));
    return h;
  };
  const jobs = (state.contracts ?? []).filter((c) => c.status === "active" && c.kind === "specimens");
  const racks = state.ship.specimens ?? {};
  for (const key of Object.keys(racks)) if (jobs.some((c) => specimenFits(c, key))) get(key).contract = true;
  for (const p of trackedProjects(state)) {
    for (const req of p.needs) {
      if (req.kind !== "specimens") continue;
      let left = req.count;
      for (const [key, n] of matchingSpecimens(state, req)) {
        const h = get(key);
        if (h.contract) continue;
        const take = Math.min(left, n - h.research);
        if (take <= 0) continue;
        h.research += take;
        if (!h.projects.includes(p.name)) h.projects.push(p.name);
        left -= take;
        if (left <= 0) break;
      }
    }
  }
  return out;
}

/**
 * What `sellSpecimens(state, keys)` would pay and how many specimens it would take, without selling:
 * same selection rules (contract racks never; research holds only when selling everything), and the
 * new-species bonus paid once per species.
 */
export function specimenQuote(state: GameState, keys?: readonly string[]): { total: number; count: number } {
  const holds = specimenHolds(state);
  const seen = new Set(state.catalogedSpecies);
  let total = 0;
  let count = 0;
  for (const [key, have] of Object.entries(state.ship.specimens ?? {})) {
    if (keys && !keys.includes(key)) continue;
    const hold = holds.get(key);
    if (hold?.contract) continue;
    const n = have - (keys ? 0 : (hold?.research ?? 0));
    if (n <= 0) continue;
    const species = key.split("|")[1] ?? key;
    const bonus = seen.has(species) ? 0 : NEW_SPECIES_BONUS;
    seen.add(species);
    total += Math.round(n * specimenUnitPrice(state, key)) + bonus;
    count += n;
  }
  return { total, count };
}

// --- the selected hex (playtest 13) ---------------------------------------------------------------

export interface HexRoute {
  vehicle: "rover" | "boat";
  /** Straight-line distance, km. */
  km: number;
  reachable: boolean;
  /** For a reachable hex: the route's time (hours), energy, and whether the cells hold enough. */
  hours?: number;
  energy?: number;
  enough?: boolean;
  /** Why it can't go there. */
  reason?: string;
}

export interface HexInfo {
  x: number;
  y: number;
  /** A clan outpost's buildings on this hex (AW-260), and whether the ship is in its region to use it. */
  outpost: { name: string; title: string; here: boolean } | null;
  terrain: string;
  region: number | null;
  /** Swept by the rover's sensors (otherwise only orbital readings). */
  explored: boolean;
  shipKm: number;
  /** Could the ship hop and set down here, and what would it burn? */
  ship: { canSetDown: boolean; fuel: number | null; reason?: string };
  /** The vehicle that's out (rover or boat), if any. */
  route: HexRoute | null;
  /** The other vehicle, if one is parked (the boat moored while the rover is ashore): distance only. */
  parked: { vehicle: "rover" | "boat"; km: number } | null;
}

/** Everything the surface view's Selected Hex panel shows about one hex (planet-wide coordinates). */
export function hexInfo(state: GameState, world: World, x: number, y: number): HexInfo | null {
  const loc = state.location;
  if (loc.kind !== "surface") return null;
  const surface = world.surface(loc.bodyId);
  const t = surface.terrainAt(x, y);
  if (t === null) return null;
  const body = world.body(loc.bodyId).body;
  const region = surface.regionAt(x, y);
  let explored = false;
  if (region !== null) {
    const o = surface.origin(region);
    explored = isExplored(knowledge(state, loc.bodyId, region), x - o.x, y - o.y);
  }
  const here = { x, y };
  const ship = shipTile(state, world);
  const km = (p: Vec2) => Math.round(hexDistance(p, here) * TILE_KM);

  let shipInfo: HexInfo["ship"];
  if (!canEnter(surface, x, y, false)) shipInfo = { canSetDown: false, fuel: null, reason: "No open, level ground to set down on." };
  else if (ship.x === x && ship.y === y) shipInfo = { canSetDown: false, fuel: null, reason: "The ship is here." };
  else {
    const fuel = hopFuelTo(state, world, x, y);
    shipInfo = {
      canSetDown: true,
      fuel,
      ...(loc.rover ? { reason: "Stow the rover first." } : fuel > state.ship.fuel ? { reason: `Needs ${fuel} fuel.` } : {}),
    };
  }

  let route: HexRoute | null = null;
  if (loc.rover) {
    const v = vehicleOf(loc.rover);
    const base: HexRoute = { vehicle: v, km: km(loc.rover), reachable: false };
    if (loc.rover.x === x && loc.rover.y === y) route = { ...base, reachable: true, hours: 0, energy: 0, enough: true };
    else {
      const mobility = vehicleMobility(state, world);
      const path = canEnter(surface, x, y, mobility) ? findPath(surface, loc.rover, here, mobility) : null;
      if (!path) {
        route = {
          ...base,
          reason: v === "boat" ? "Not open water the boat can reach." : t === Terrain.liquid ? `${terrainName(body, t)}: the rover can't drive there.` : "No route the rover can drive.",
        };
      } else {
        const energy = routeEnergy(state, path);
        const minutes = path.reduce((sum, s) => sum + s.minutes, 0) * SHIFT_FACTOR * vehicleMinutesMult(state);
        route = { ...base, reachable: true, hours: Math.round((minutes / 60) * 10) / 10, energy: Math.round(energy * 10) / 10, enough: energy <= loc.rover.energy };
      }
    }
  }
  const parkedState = loc.parkedBoat ? { vehicle: "boat" as const, p: loc.parkedBoat } : null;
  const post = outpostOnHex(state, world, loc.bodyId, here);
  return {
    x,
    y,
    outpost: post ? { name: post.name, title: outpostTitle(post), here: currentOutpost(state, world)?.id === post.id } : null,
    terrain: terrainName(body, t),
    region,
    explored,
    shipKm: km(ship),
    ship: shipInfo,
    route,
    parked: parkedState ? { vehicle: parkedState.vehicle, km: km(parkedState.p) } : null,
  };
}

/** Remember the Intrepid's prices as of now (on docking): out in the field, that's all the captain knows. */
export function notePrices(state: GameState): void {
  const prices: Partial<Record<CommodityId, number>> = {};
  for (const id of COMMODITY_IDS) prices[id] = Math.round(sellPrice(state.market, id));
  state.knownPrices = { t: state.time, prices };
}

/** A good's price at the Intrepid as the captain last saw it (the live price while docked). */
export function lastKnownPrice(state: GameState, id: CommodityId): { price: number; asOf: number | null } {
  if (state.location.kind === "intrepid" || !state.knownPrices) return { price: Math.round(sellPrice(state.market, id)), asOf: null };
  return { price: state.knownPrices.prices[id] ?? Math.round(sellPrice(state.market, id)), asOf: state.knownPrices.t };
}

/** Regions of this world where the sensors have identified a deposit or a plant, for the surface lists (playtest 14). */
export function regionsWithFinds(state: GameState, bodyId: string): number[] {
  const prefix = `${bodyId}#`;
  const out: number[] = [];
  for (const [key, k] of Object.entries(state.regions ?? {})) {
    if (!key.startsWith(prefix)) continue;
    if ((k.discovered?.length ?? 0) > 0 || (k.floraFound?.length ?? 0) > 0) out.push(Number(key.slice(prefix.length)));
  }
  return out.sort((a, b) => a - b);
}
