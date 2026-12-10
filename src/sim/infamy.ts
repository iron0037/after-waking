/**
 * The pirate's ending (AW-297 phase 3): Harrow's Reserve. In AW 9, Captain Vesna Harrow of the Long Goodbye took the
 * Exchange's payroll freighter, and the first-year plicite reserve aboard, and was never seen again. The old hands at
 * the dens still argue about where she put it. A captain with enough of a name of their own can follow the trail:
 *
 * 1. The story: an old hand at a den's bar tells it, and says where the Long Goodbye's shuttle was found, gutted.
 * 2. Her charts: searching the shuttle's wreck turns up Harrow's charts, ciphered. Her quartermaster had the key, and
 *    Helm holds him at a patrol station.
 * 3. The quartermaster: spring him (the station's cutter fights), and he reads the charts: the Long Goodbye drifts
 *    in a far system.
 * 4. Her log: an Exchange salvage cutter is already working the ghost ship. Beat it, board her, and Harrow's last
 *    log names the world and the region where the reserve is buried.
 * 5. The reserve: land there, drive the rover to the spot the log marks (AW-324), and raise it. That ends the career,
 *    rich and infamous (src/sim/ending.ts).
 *
 * Every place is fixed by the seed, near a den (an outlaw has to refuel somewhere) and out of Helm's sight. A universe
 * without a den has no trail: the ending is locked there (2026-11-29; founding outposts may change that one day). One
 * without a Helm station holds the quartermaster aboard a prison transport parked on Helm's own charted lanes (AW-326).
 */
import { BASE_STATS, CLAN_NAMES } from "../data/ship";
import { PATROL_CAPTAINS, PATROL_CUTTER, SALVAGE_CUTTER, SALVAGE_CAPTAINS } from "../data/combat";
import { xpSnapshot } from "./combat";
import { landingAccess } from "./environment";
import { distanceLy } from "./galaxy";
import { currentOutpost } from "./outpostservices";
import { outposts, type Outpost } from "./outposts";
import { helmWatches } from "./piracy";
import { changeRep, tierOf } from "./reputation";
import { fail, ok, type Result } from "./result";
import { rngFor } from "./rng";
import { advanceTime, log, withRng, type GameState } from "./state";
import { HOUR, type Vec2 } from "./units";
import { findPath } from "./pathfinding";
import { hexDistance } from "./hex";
import { TERRAIN_INFO } from "./surface";
import type { World } from "./world";

export type LeadId = "story" | "charts" | "quartermaster" | "log";
export const LEAD_ORDER: readonly LeadId[] = ["story", "charts", "quartermaster", "log"];

export interface InfamyTrail {
  /** Each lead found, and what it said (the text since AW-320; older saves find it in the journal). */
  leads: { id: LeadId; t: number; text?: string }[];
}

/** The infamy that gets the old hands talking. */
export const TRAIL_OPENS_AT = 8;
/** A round for the bar, and the old hand's memory with it. */
export const STORY_PRICE = 500;
/** Hours to search the shuttle's wreck. */
export const WRECK_SEARCH_HOURS = 12;
/** What the reserve is worth, at the Exchange's own valuation. */
export const HOARD_VALUE = 1_500_000;
export const HARROW = "Vesna Harrow";
export const QUARTERMASTER = "Ivo Brandt";

/**
 * How well known the captain is in the lanes: merchants taken, attacks Helm has on file, and breakouts (three apiece:
 * the dens tell those stories for years).
 */
export function infamy(state: GameState): number {
  const breakouts = (state.contracts ?? []).filter((c) => c.kind === "breakout" && c.brokenOut).length;
  return (state.stats.merchantsTaken ?? 0) + (state.piracy?.reported ?? 0) + 3 * breakouts + ((state.infamy?.leads ?? []).some((l) => l.id === "quartermaster") ? 3 : 0);
}

export function hasLead(state: GameState, id: LeadId): boolean {
  return (state.infamy?.leads ?? []).some((l) => l.id === id);
}

/** The next lead to find, or null when the log is in hand. */
export function nextLead(state: GameState): LeadId | null {
  return LEAD_ORDER.find((id) => !hasLead(state, id)) ?? null;
}

function addLead(state: GameState, id: LeadId, text: string): void {
  state.infamy ??= { leads: [] };
  if (hasLead(state, id)) return;
  state.infamy.leads.push({ id, t: state.time, text });
  log(state, "discovery", `Harrow's Reserve: ${text}`);
}

// --- where it all is ----------------------------------------------------------------------------

export interface TrailPlaces {
  /** The Long Goodbye's shuttle, gutted. */
  wreck: string;
  /** Where Helm holds the quartermaster: a patrol station (an outpost id), or, in a universe without one, a prison
   * transport parked in this system: a charted one, on Helm's own lanes (AW-326). */
  station?: string;
  brig?: string;
  /** Where the Long Goodbye drifts. */
  ghost: string;
  hoard: { systemId: string; bodyId: string; region: number };
}

const placesMemo = new WeakMap<World, TrailPlaces | null>();

/** The trail's places for this universe, or null without a den (no den, no story, no ending). */
export function trailPlaces(world: World): TrailPlaces | null {
  if (placesMemo.has(world)) return placesMemo.get(world) ?? null;
  const all = outposts(world);
  const dens = all.filter((o) => o.clan === "freebooters");
  const stations = all.filter((o) => o.clan === "helm");
  let out: TrailPlaces | null = null;
  if (dens.length > 0) {
    const g = world.galaxy;
    // Near a den, where an outlaw refuels.
    const homes = dens.map((d) => d.systemId);
    const nearDen = (id: string, max: number) => homes.some((h) => h !== id && distanceLy(g, h, id) <= max);
    const quiet = g.systems.filter((s) => !s.home && !helmWatches(world, s.id) && !dens.some((d) => d.systemId === s.id));
    // Within a den's reach, widening if this universe is sparse.
    let pool = quiet.filter((s) => nearDen(s.id, 12));
    if (pool.length < 3) pool = quiet.filter((s) => nearDen(s.id, 20));
    if (pool.length < 3) pool = quiet;
    const rng = rngFor(world.seed, "harrow");
    const ids = pool.map((s) => s.id).sort();
    const pick = (from: string[]) => from[rng.int(0, from.length - 1)] as string;
    const wreck = pick(ids);
    const farFromWreck = ids.filter((id) => id !== wreck && distanceLy(g, wreck, id) >= 6);
    const ghost = pick(farFromWreck.length > 0 ? farFromWreck : ids.filter((id) => id !== wreck));
    // The reserve: a world the stock ship can land on, somewhere else again.
    // Near the den if a world there will do; failing that, anywhere quiet.
    const others = quiet.map((s) => s.id).filter((id) => !ids.includes(id)).sort();
    const hoardSystems = ids.filter((id) => id !== wreck && id !== ghost);
    let hoard: TrailPlaces["hoard"] | null = null;
    // A seeded shuffle (never a random sort comparator: engines sort differently, and the place must be the same everywhere).
    const order = [...hoardSystems];
    for (let i = order.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      [order[i], order[j]] = [order[j] as string, order[i] as string];
    }
    for (const id of [...order, ...others]) {
      const bodies = world.system(id).bodies.filter((b) => (b.kind === "barren" || b.kind === "desert" || (b.kind === "ice" && !b.sea)) && b.regions >= 4 && landingAccess(b, BASE_STATS.ratings).ok);
      if (bodies.length === 0) continue;
      const b = bodies[rng.int(0, bodies.length - 1)]!;
      hoard = { systemId: id, bodyId: b.id, region: rng.int(0, b.regions - 1) };
      break;
    }
    const station = [...stations].sort((a, b) => distanceLy(g, wreck, a.systemId) - distanceLy(g, wreck, b.systemId))[0];
    const brigs = ids.filter((id) => id !== wreck && id !== ghost && id !== hoard?.systemId);
    // The transport: Helm keeps to the charted lanes, so the charted system nearest the wreck that the trail isn't using.
    const used = new Set([wreck, ghost, hoard?.systemId, ...homes]);
    const lane = g.systems
      .filter((s) => s.charted && !s.home && !used.has(s.id))
      .sort((a, b) => distanceLy(g, wreck, a.id) - distanceLy(g, wreck, b.id) || a.id.localeCompare(b.id))[0];
    // (The old pick still draws from the stream, so nothing after it moves.)
    const quietBrig = brigs.length > 0 ? pick(brigs) : wreck;
    if (hoard && ids.length >= 3) out = station ? { wreck, station: station.id, ghost, hoard } : { wreck, brig: lane?.id ?? quietBrig, ghost, hoard };
  }
  placesMemo.set(world, out);
  return out;
}

function sysName(world: World, id: string): string {
  return world.galaxy.systems.find((s) => s.id === id)?.name ?? id;
}

function stationOf(world: World, places: TrailPlaces): Outpost | undefined {
  return outposts(world).find((o) => o.id === places.station);
}

/** Where the quartermaster is held, for the trail's words: "Thule Station, the Helm patrol station on X in Y". */
function brigText(world: World, p: TrailPlaces): string {
  const st = stationOf(world, p);
  if (st) {
    const { body, detail } = world.body(st.bodyId);
    return `${st.name}, the Helm patrol station on ${body.name} in ${detail.system.name}`;
  }
  return `a Helm prison transport parked in ${sysName(world, p.brig as string)}`;
}

/** Can the old hand's story be heard here? Only at a den's bar. */
export function storyVenueHere(state: GameState, world: World): boolean {
  return currentOutpost(state, world)?.clan === "freebooters";
}

// --- 1. the story, at a den's bar ---------------------------------------------------------------

/** Why the old hand won't tell you yet (empty if they will). */
export function storyBlockers(state: GameState, world: World): string[] {
  if (state.ending) return ["This career is over."];
  if (!trailPlaces(world)) return ["Nobody here has heard of Harrow."];
  if (!storyVenueHere(state, world)) return ["The story is told at a den's bar."];
  if (hasLead(state, "story")) return ["You've heard it."];
  const tier = tierOf(state, "freebooters");
  if (tier !== "friendly" && tier !== "trusted") return ["The old hands don't talk to someone the Freebooters don't know."];
  if (infamy(state) < TRAIL_OPENS_AT) return [`The old hands don't talk to just anyone. Make more of a name for yourself (infamy ${infamy(state)} of ${TRAIL_OPENS_AT}).`];
  if (state.credits < STORY_PRICE) return [`A round for the bar costs ${STORY_PRICE.toLocaleString()} cr.`];
  return [];
}

export function hearTheStory(state: GameState, world: World): Result<string> {
  const why = storyBlockers(state, world);
  if (why.length > 0) return fail(why[0] as string);
  const p = trailPlaces(world) as TrailPlaces;
  state.credits -= STORY_PRICE;
  advanceTime(state, 3 * HOUR);
  const text =
    `Over a round for the bar, an old hand tells it: how ${HARROW} took the Exchange's payroll freighter in AW 9, the first-year plicite reserve aboard, ` +
    `and was never seen again. Her shuttle turned up years later in ${sysName(world, p.wreck)}, gutted. "Nobody's been back. Nobody's that stupid."`;
  addLead(state, "story", text);
  return ok(text);
}

// --- 2. the shuttle's wreck ----------------------------------------------------------------------

export function wreckHere(state: GameState, world: World): boolean {
  const p = trailPlaces(world);
  const loc = state.location;
  return !!p && hasLead(state, "story") && !hasLead(state, "charts") && loc.kind === "space" && loc.systemId === p.wreck;
}

export function searchWreck(state: GameState, world: World): Result<string> {
  if (state.encounter) return fail("You have company already.");
  if (!wreckHere(state, world)) return fail("There's no wreck here to search.");
  const p = trailPlaces(world) as TrailPlaces;
  advanceTime(state, WRECK_SEARCH_HOURS * HOUR);
  const text =
    `In the shuttle's chart locker, behind a panel someone missed: ${HARROW}'s own charts, every waypoint in a cipher. A note in the margin: ` +
    `"Ivo has the key." Her quartermaster, ${QUARTERMASTER}, is serving his time aboard ${brigText(world, p)}.`;
  addLead(state, "charts", text);
  return ok(text);
}

// --- 3. the quartermaster ------------------------------------------------------------------------

/** Orbiting the station's world (or in the prison transport's system) with the charts in hand. */
export function quartermasterHere(state: GameState, world: World): boolean {
  const p = trailPlaces(world);
  const loc = state.location;
  if (!p || !hasLead(state, "charts") || hasLead(state, "quartermaster") || loc.kind !== "space") return false;
  const st = stationOf(world, p);
  return st ? st.bodyId === loc.orbiting : loc.systemId === p.brig;
}

/** Come in over the station for him: its cutter fights at medium range. */
export function springQuartermaster(state: GameState, world: World): Result<void> {
  if (state.encounter) return fail("You have company already.");
  if (!quartermasterHere(state, world)) return fail("Find where Helm holds him, with Harrow's charts aboard.");
  const where = stationOf(world, trailPlaces(world) as TrailPlaces)?.name ?? "the prison transport";
  const loc = state.location as Extract<GameState["location"], { kind: "space" }>;
  const r = PATROL_CUTTER;
  const cap = withRng(state, (rng) => rng.pick(PATROL_CAPTAINS));
  state.encounter = {
    kind: "patrol",
    stage: "battle",
    raider: r.id,
    raiderName: r.name,
    captain: `Lieutenant ${cap}`,
    bounty: 0,
    nerve: r.nerve,
    enemy: { hull: r.hull, hullMax: r.hull, laser: r.laser, kinetic: r.kinetic, shields: r.shields, speed: r.speed, damage: { drives: 0, weapons: 0, sensors: 0 } },
    demand: 0,
    range: 1,
    turn: 0,
    talked: false,
    systemId: loc.systemId,
    trailStep: "quartermaster",
    trailWinText: winText(world, "quartermaster"),
    xpStart: xpSnapshot(state),
    log: [`You come in fast on ${where} for ${QUARTERMASTER}. The alarms go up, and a ${r.name} under Lieutenant ${cap} comes out to meet you at medium range.`],
  };
  log(state, "warning", `At ${where} for Harrow's quartermaster: a ${r.name} came out to meet you.`);
  return ok(undefined);
}

// --- 4. the ghost ship ---------------------------------------------------------------------------

export function ghostHere(state: GameState, world: World): boolean {
  const p = trailPlaces(world);
  const loc = state.location;
  return !!p && hasLead(state, "quartermaster") && !hasLead(state, "log") && loc.kind === "space" && loc.systemId === p.ghost;
}

/** Close with the Long Goodbye: an Exchange salvage cutter is already alongside, and won't share. */
export function boardGhostShip(state: GameState, world: World): Result<void> {
  if (state.encounter) return fail("You have company already.");
  if (!ghostHere(state, world)) return fail("The Long Goodbye isn't here.");
  const loc = state.location as Extract<GameState["location"], { kind: "space" }>;
  const r = SALVAGE_CUTTER;
  const cap = withRng(state, (rng) => rng.pick(SALVAGE_CAPTAINS));
  state.encounter = {
    kind: "patrol",
    stage: "battle",
    raider: r.id,
    raiderName: r.name,
    captain: cap,
    bounty: 0,
    nerve: r.nerve,
    enemy: { hull: r.hull, hullMax: r.hull, laser: r.laser, kinetic: r.kinetic, shields: r.shields, speed: r.speed, damage: { drives: 0, weapons: 0, sensors: 0 } },
    demand: 0,
    range: 1,
    turn: 0,
    talked: false,
    systemId: loc.systemId,
    trailStep: "log",
    trailWinText: winText(world, "log"),
    xpStart: xpSnapshot(state),
    log: [
      `The Long Goodbye hangs dark against the stars, tumbling slowly, exactly where ${QUARTERMASTER} said. An ${r.name} under Captain ${cap} is already ` +
        `clamped to her hull. "This wreck is Exchange property. Stand off." Her guns come round.`,
    ],
  };
  log(state, "warning", `The Long Goodbye found, and an ${r.name} already alongside her.`);
  return ok(undefined);
}

// --- the fights' outcomes (called from combat) ---------------------------------------------------

/** What winning a trail fight reveals, worked out when it starts (combat doesn't carry the world). */
function winText(world: World, step: LeadId): string {
  const p = trailPlaces(world) as TrailPlaces;
  if (step === "quartermaster") {
    return (
      `You set down in the cutter's wake and spring ${QUARTERMASTER}, older than his file photo and laughing. Aboard, he reads Harrow's charts like a letter ` +
      `from home: "Harrow never scuttled the ship. The Long Goodbye's drifting in ${sysName(world, p.ghost)}, reactor cold. The ship's log will say where the rest is."`
    );
  }
  const { body, detail } = world.body(p.hoard.bodyId);
  return (
    `The salvagers cut loose and run. Aboard the Long Goodbye, in frost on the bridge, ${HARROW}'s last log entry: the reserve is buried on ${body.name} ` +
    `in ${detail.system.name}, region ${p.hoard.region + 1}. "Whoever reads this: it was never the Exchange's to begin with."`
  );
}

/** A trail fight won: the quartermaster sprung, or the salvagers driven off and the log read. Returns the result text. */
export function trailFightWon(state: GameState, step: LeadId, text: string): string {
  if (step === "quartermaster") {
    changeRep(state, "helm", -35, "Broke a prisoner out of a patrol station");
    changeRep(state, "freebooters", 5, `Sprang ${HARROW}'s quartermaster`);
  } else changeRep(state, "exchange", -10, "Drove off an Exchange salvage crew");
  addLead(state, step, text);
  return text;
}

/** A trail fight lost or broken off. The quartermaster's station costs you with Helm; the salvagers just keep working. */
export function trailFightFailed(state: GameState, step: LeadId): string {
  if (step === "quartermaster") {
    changeRep(state, "helm", -15, "Attacked a patrol station");
    return "Helm knows who tried.";
  }
  return "The salvagers go back to work on the Long Goodbye. She'll be there a while yet.";
}

/** Who took the hold when a trail fight is lost: Helm impounds it; the salvagers simply strip it. */
export function trailFightTaker(step: LeadId | undefined): string {
  return step === "log" ? "the salvagers strip" : "Helm impounds";
}

// --- 5. the reserve -----------------------------------------------------------------------------

const spotMemo = new WeakMap<World, Vec2 | null>();

/**
 * The hex where the reserve is buried (AW-324), in planet-wide coordinates: open ground in the log's region, a short
 * drive from where a ship sets down there, that a stock rover can reach without climbing.
 */
export function hoardSpot(world: World): Vec2 | null {
  if (spotMemo.has(world)) return spotMemo.get(world) ?? null;
  const p = trailPlaces(world);
  let spot: Vec2 | null = null;
  if (p) {
    const surface = world.surface(p.hoard.bodyId);
    const landing = surface.landing(p.hoard.region);
    const rng = rngFor(world.seed, "harrow-spot");
    const o = surface.origin(p.hoard.region);
    for (let tries = 0; tries < 400 && !spot; tries++) {
      const c = { x: o.x + rng.int(2, 45), y: o.y + rng.int(2, 45) };
      const d = hexDistance(c, landing);
      // The farther tries relax the distance, so a cramped region still gets a spot.
      if (d < (tries < 300 ? 6 : 3) || d > (tries < 300 ? 14 : 24)) continue;
      if (surface.regionAt(c.x, c.y) !== p.hoard.region) continue;
      const t = surface.terrainAt(c.x, c.y);
      if (t === null || TERRAIN_INFO[t].passable !== "yes") continue;
      if (findPath(surface, landing, c, false)) spot = c;
    }
    spot ??= landing;
  }
  spotMemo.set(world, spot);
  return spot;
}

/** Landed in the log's region, log in hand: the spot is on the map. */
export function hoardRegionHere(state: GameState, world: World): boolean {
  const p = trailPlaces(world);
  const loc = state.location;
  return !!p && hasLead(state, "log") && loc.kind === "surface" && loc.bodyId === p.hoard.bodyId && loc.region === p.hoard.region;
}

/** The rover on the spot (AW-324): the reserve can come up. */
export function hoardHere(state: GameState, world: World): boolean {
  const loc = state.location;
  const spot = hoardSpot(world);
  if (!spot || !hoardRegionHere(state, world) || loc.kind !== "surface") return false;
  const at = loc.rover ?? loc.ship;
  return !!at && at.x === spot.x && at.y === spot.y;
}

export function hoardBlockers(state: GameState, world: World): string[] {
  if (state.ending) return ["This career is over."];
  if (state.encounter) return ["You have company already."];
  if (!hoardRegionHere(state, world)) return ["The reserve isn't here."];
  if (!hoardHere(state, world)) return ["Drive the rover onto the spot the log marks (the ✕ on the map)."];
  return [];
}

/** What springing the quartermaster attacks, in words (AW-323): the patrol station, or Helm's prison transport. */
export function quartermasterTarget(world: World): string {
  const p = trailPlaces(world);
  const st = p ? stationOf(world, p) : undefined;
  return st ? `${st.name}, a Helm patrol station` : "a Helm prison transport";
}

/** Where the story paths point on the star map (AW-325): Harrow's next lead, by system. */
export function trailTarget(state: GameState, world: World): { systemId: string; text: string } | null {
  const p = trailPlaces(world);
  if (!p || state.ending || !hasLead(state, "story")) return null;
  const text = trailHint(state, world) ?? "";
  switch (nextLead(state)) {
    case "charts":
      return { systemId: p.wreck, text };
    case "quartermaster": {
      const st = stationOf(world, p);
      return { systemId: st ? st.systemId : (p.brig as string), text };
    }
    case "log":
      return { systemId: p.ghost, text };
    case null:
      return { systemId: p.hoard.systemId, text };
    default:
      return null;
  }
}

/** A story path's own page in the journal (AW-320), like the Covenant's dossier: each step found, and what's next. */
export interface TrailLog {
  title: string;
  /** Each step, with when it happened if that's worth saying. */
  found: { id: string; title: string; t?: number; text: string }[];
  total: number;
  /** What the count counts ("leads found" unless said otherwise). */
  unit?: string;
  /** Where to go now, or null when there's nothing more to do. */
  next: string | null;
}

const LEAD_TITLES: Record<LeadId, string> = {
  story: "The old hand's story",
  charts: `${HARROW}'s charts`,
  quartermaster: `${QUARTERMASTER}, the quartermaster`,
  log: "The Long Goodbye's log",
};

/** Harrow's Reserve, as the journal shows it: null until the first lead. */
export function reserveLog(state: GameState, world: World): TrailLog | null {
  const leads = state.infamy?.leads ?? [];
  if (leads.length === 0) return null;
  const found = LEAD_ORDER.flatMap((id) => {
    const lead = leads.find((l) => l.id === id);
    if (!lead) return [];
    // Saves from before the text was kept: the journal has it.
    const text = lead.text ?? state.journal.find((e) => e.t === lead.t && e.text.startsWith("Harrow's Reserve: "))?.text.slice("Harrow's Reserve: ".length) ?? "";
    return [{ id, title: LEAD_TITLES[id], t: lead.t, text }];
  });
  return { title: "Harrow's Reserve", found, total: LEAD_ORDER.length, next: state.ending ? null : trailHint(state, world) };
}

/** The trail's journal for the den's panel: each lead found, and where the next one points. */
export function trailHint(state: GameState, world: World): string | null {
  const p = trailPlaces(world);
  if (!p) return null;
  switch (nextLead(state)) {
    case "story":
      return null;
    case "charts":
      return `Search the shuttle's wreck in ${sysName(world, p.wreck)}: fly in-system and look for it.`;
    case "quartermaster": {
      const st = stationOf(world, p);
      return st
        ? `Spring ${QUARTERMASTER} from ${st.name} (${CLAN_NAMES.helm}): orbit ${world.body(st.bodyId).body.name} in ${sysName(world, st.systemId)}. Its cutter will fight.`
        : `Spring ${QUARTERMASTER} from the Helm prison transport in ${sysName(world, p.brig as string)}. Its cutter will fight.`;
    }
    case "log":
      return `Find the Long Goodbye in ${sysName(world, p.ghost)}.`;
    case null: {
      const { body, detail } = world.body(p.hoard.bodyId);
      return `Land on ${body.name} in ${detail.system.name}, region ${p.hoard.region + 1}, drive the rover to the spot the log marks, and raise the reserve.`;
    }
  }
}
