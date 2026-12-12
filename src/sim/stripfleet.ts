/**
 * The strip-fleet (AW-315, docs/aliens.md phase 3): nomads who strip worlds bare and move on. A universe holds them
 * instead of the Remnant on some rolls (by rank: settings.ts). They keep to a far uncharted star, around a world
 * they're stripping, and they don't talk: every meeting is a demand for a share of the hold, or a fight.
 *
 * - **Crippled, not destroyed.** Beaten by them, the ship loses its whole hold (and sometimes a piece of gear they
 *   want to study), and drifts with dead drives where it was beaten. The usual rescues take over (Helm's tow).
 * - **Pacifying them.** Tribute (ore and plicite, by value) and respect (their ships beaten) both high enough, and they
 *   stand down. A stubborn fleet (about one in three) takes the tribute and wants more: it only buys time.
 * - **The hunt (with time pressure on).** Time and fold wake (every fold, louder near home) bring them toward the
 *   Intrepid: scouts sighted on the star map, Helm's warnings, scouts in the charted systems, a final warning, and
 *   then Shattered Dreams (ending.ts). Driving off scouts, reporting them to Helm, tribute, and folding less push it back.
 */
import { STRIP_REAVER, STRIP_SCOUT, type RaiderTemplate } from "../data/combat";
import { ORE_IDS, type CommodityId } from "../data/commodities";
import { UPGRADES_BY_ID } from "../data/ship";
import { farAlienStar, aliensOn } from "./aliens";
import type { Encounter } from "./combat";
import { xpSnapshot } from "./combat";
import { sellPrice } from "./economy";
import { INTREPID_POS } from "./galaxy";
import { fail, ok, type Result } from "./result";
import { rngFor } from "./rng";
import { HUNT_YEARS, timePressureOf, universeOf } from "./settings";
import { removeCargo } from "./ship";
import { log, withRng, type GameState } from "./state";
import { DAY, dist, YEAR, type Vec2 } from "./units";
import type { World } from "./world";

export interface StripFleetState {
  /** When their star was found. */
  seenAt?: number;
  /** Their ships beaten (reavers count double). */
  respect: number;
  /** Tribute paid, by value at the Intrepid's prices. */
  tribute: number;
  pacifiedAt?: number;
  /** The hunt: 0 at the start, 1 when they reach the Intrepid. */
  hunt: number;
  /** The highest warning given (0–4). */
  stage: number;
  /** Scout meetings not yet reported to Helm. */
  reports: number;
  /** When they reached the Intrepid. */
  arrivedAt?: number;
}

export interface StripPlace {
  systemId: string;
  /** The world they're stripping. */
  bodyId: string;
}

/** Respect and tribute it takes to pacify a fleet that can be pacified. */
export const RESPECT_TO_PACIFY = 3;
export const TRIBUTE_TO_PACIFY = 60_000;
/** Their demand at a hail: this share of the hold. */
export const STRIP_DEMAND = 0.5;
/** Chance a scout stops you on arrival in a charted system, once the hunt has reached them (stage 3). */
export const SCOUT_CHANCE = 0.3;
/** How much each push-back moves the hunt. */
export const SCOUT_BEATEN_PUSH = 0.04;
export const HELM_REPORT_PUSH = 0.02;
/** Hunt pushed back per 1,000 cr of tribute. */
export const TRIBUTE_PUSH_PER_K = 0.004;
/** Chance they cut a piece of gear out of a beaten ship to study. */
export const GEAR_TAKEN_CHANCE = 0.3;
/** The warnings: hunt levels at which each stage begins. */
export const HUNT_STAGES = [0.3, 0.5, 0.7, 0.9] as const;
/** Share of the hunt's pace that comes from time alone; the rest is fold wake. */
const TIME_SHARE = 0.4;
/** Folds a year at a normal pace (the career report's competent captain), and their average loudness then. */
const FOLDS_PER_YEAR = 11;
const NORMAL_LOUDNESS = 1.2;

// --- where they are --------------------------------------------------------------------------------

const placeMemo = new WeakMap<World, StripPlace | null>();

/** Is this the strip-fleet's universe? */
export function stripUniverse(seed: number): boolean {
  return aliensOn(seed) && universeOf(seed).species === "stripfleet";
}

/** Their star and the world they're stripping: a far uncharted star with a solid world to work. Null without them. */
export function stripPlace(world: World): StripPlace | null {
  if (placeMemo.has(world)) return placeMemo.get(world) ?? null;
  let out: StripPlace | null = null;
  if (stripUniverse(world.seed)) {
    const solid = (id: string) => world.system(id).bodies.filter((b) => b.regions > 0 && b.kind !== "gasGiant" && b.kind !== "iceGiant");
    const picked = farAlienStar(world, "strip-fleet", (id) => solid(id).length > 0);
    if (picked) {
      const bodies = solid(picked.systemId).sort((a, b) => b.radiusEarth - a.radiusEarth);
      out = { systemId: picked.systemId, bodyId: bodies[0]!.id };
    }
  }
  placeMemo.set(world, out);
  return out;
}

/** About one fleet in three can't be pacified: tribute only buys time. Fixed for the seed. */
export function stripStubborn(seed: number): boolean {
  return rngFor(seed, "strip-fleet-stubborn").next() < 1 / 3;
}

export function stripState(state: GameState): StripFleetState | null {
  if (!stripUniverse(state.seed)) return null;
  state.stripFleet ??= { respect: 0, tribute: 0, hunt: 0, stage: 0, reports: 0 };
  return state.stripFleet;
}

export function stripPacified(state: GameState): boolean {
  return state.stripFleet?.pacifiedAt !== undefined;
}

/** Is the hunt on in this career? The strip-fleet, time pressure, and not yet pacified. */
export function huntOn(state: GameState): boolean {
  return stripUniverse(state.seed) && HUNT_YEARS[timePressureOf(state)] !== null && !stripPacified(state) && !state.ending;
}

// --- meeting them ----------------------------------------------------------------------------------

function stripEncounter(state: GameState, systemId: string, r: RaiderTemplate, intro: string): void {
  state.encounter = {
    kind: "strip",
    stage: "hail",
    raider: r.id,
    raiderName: r.name,
    captain: "",
    bounty: 0,
    nerve: r.nerve,
    enemy: { hull: r.hull, hullMax: r.hull, laser: r.laser, kinetic: r.kinetic, shields: r.shields, speed: r.speed, damage: { drives: 0, weapons: 0, sensors: 0 } },
    demand: STRIP_DEMAND,
    range: 2,
    turn: 0,
    talked: false,
    systemId,
    xpStart: xpSnapshot(state),
    log: [intro],
  } satisfies Encounter;
}

/** Folding in: their star is found at once, and a reaver comes for the hold; later, scouts in the charted systems. */
export function stripOnArrival(state: GameState, world: World, systemId: string): void {
  const f = stripState(state);
  const p = stripPlace(world);
  if (!f || !p || state.encounter) return;
  const sys = world.galaxy.systems.find((s) => s.id === systemId);
  if (systemId === p.systemId) {
    if (f.seenAt === undefined) {
      f.seenAt = state.time;
      log(
        state,
        "discovery",
        `Ships at ${sys?.name ?? "the star"} that aren't human: dozens of them, long and dark, strung around ${world.body(p.bodyId).body.name} like ` +
          `a net, and the world beneath them is being taken apart. The crew call them the strip-fleet before anyone decides to.`,
      );
    }
    if (stripPacified(state)) return;
    stripEncounter(
      state,
      systemId,
      STRIP_REAVER,
      `A strip-fleet reaver peels off the net and comes straight for you. No hail, no words: a pulse of light that your comms officer reads as a single ` +
        `meaning, over and over. Half of what you carry. Now.`,
    );
    log(state, "warning", `A strip-fleet reaver demands half the hold.`);
    return;
  }
  // Scouts in the charted systems, once the hunt has come that far (stage 3).
  if (!huntOn(state) || f.stage < 3 || !(sys?.charted || sys?.home)) return;
  if (withRng(state, (rng) => rng.next()) >= SCOUT_CHANCE) return;
  stripEncounter(
    state,
    systemId,
    STRIP_SCOUT,
    `A strip-fleet cutter is waiting at ${sys.name}, far from its own star, sniffing along the fold lanes. It turns toward you and flashes its one demand: half the hold.`,
  );
  log(state, "warning", `A strip-fleet scout at ${sys.name}: they've come this far.`);
}

/** What a beaten strip-fleet ship means: respect, and a scout's word that never reaches the fleet. */
export function stripShipBeaten(state: GameState, e: Encounter, how: "won" | "driven off"): string {
  const f = stripState(state);
  if (!f) return "";
  const scout = e.raider === STRIP_SCOUT.id;
  f.respect += how === "won" ? (scout ? 1 : 2) : scout ? 0.5 : 1;
  if (scout) {
    f.reports++;
    f.hunt = Math.max(0, f.hunt - SCOUT_BEATEN_PUSH);
  }
  const sunk = how === "won" ? `The ${e.raiderName} doesn't strike: it scuttles, and the flash lights up half the system.` : "";
  const after = scout ? " Whatever it saw won't reach the fleet. Report it to Helm when you dock." : " Somewhere in the net, they'll have noticed.";
  return `${sunk}${after}${tryPacify(state)}`.trim();
}

/**
 * Beaten or struck to them: they strip the whole hold, sometimes cut out a piece of gear to study, and leave the
 * drives dead. The ship drifts where it was beaten; a tow can bring it home.
 */
export function stripCripple(state: GameState): string {
  let lost = 0;
  for (const [id, t] of Object.entries(state.ship.cargo) as [CommodityId, number][]) lost += removeCargo(state.ship.cargo, id, t);
  const damage = state.ship.damage ?? { hull: 0, drives: 0, weapons: 0, sensors: 0 };
  damage.drives = 100;
  state.ship.damage = damage;
  let gear = "";
  const taken = withRng(state, (rng) => (state.ship.upgrades.length > 0 && rng.chance(GEAR_TAKEN_CHANCE) ? rng.int(0, state.ship.upgrades.length - 1) : -1));
  if (taken >= 0) {
    const id = state.ship.upgrades.splice(taken, 1)[0] as string;
    gear = ` They cut the ${UPGRADES_BY_ID.get(id)?.name.toLowerCase() ?? "gear"} out of the hull and take it with them.`;
  }
  return `They board in silence and strip the hold bare (${Math.round(lost * 10) / 10} t).${gear} When they leave, the drives are slag: you're adrift. Call a tow.`;
}

// --- tribute and peace -----------------------------------------------------------------------------

/** The ore and plicite aboard, and what they're worth as tribute. */
export function tributeAboard(state: GameState): { tonnes: number; value: number } {
  let tonnes = 0;
  let value = 0;
  for (const id of ORE_IDS) {
    const t = state.ship.cargo[id] ?? 0;
    if (t <= 0) continue;
    tonnes += t;
    value += t * sellPrice(state.market, id);
  }
  return { tonnes: Math.round(tonnes * 10) / 10, value: Math.round(value) };
}

/** Counted tribute: the fleet's meter, and the hunt pushed back. */
export function addTribute(state: GameState, value: number): void {
  const f = stripState(state);
  if (!f || value <= 0) return;
  f.tribute += Math.round(value);
  f.hunt = Math.max(0, f.hunt - (value / 1000) * TRIBUTE_PUSH_PER_K);
}

/** Is the ship at their star, with nothing else going on? */
export function atStripFleet(state: GameState, world: World): boolean {
  const p = stripPlace(world);
  return !!p && state.location.kind === "space" && state.location.systemId === p.systemId && !state.encounter;
}

/** Lay the hold's ore and plicite out for them, unasked. */
export function offerTribute(state: GameState, world: World): Result<{ tonnes: number; value: number }> {
  const f = stripState(state);
  if (!f || !atStripFleet(state, world)) return fail("The strip-fleet isn't here.");
  if (stripPacified(state)) return fail("They've stood down; they want nothing more from you.");
  const t = tributeAboard(state);
  if (t.tonnes <= 0) return fail("You have no ore or plicite aboard to offer.");
  for (const id of ORE_IDS) {
    const tonnes = state.ship.cargo[id] ?? 0;
    if (tonnes > 0) removeCargo(state.ship.cargo, id, tonnes);
  }
  addTribute(state, t.value);
  log(state, "trade", `You jettison ${t.tonnes} t of ore and plicite toward the net (${t.value.toLocaleString()} cr at the Intrepid's prices). A drone collects it without a word.${tryPacify(state)}`);
  return ok(t);
}

/** Stand them down once tribute and respect are both enough, unless they're the stubborn kind. Returns what to tell the captain. */
function tryPacify(state: GameState): string {
  const f = state.stripFleet;
  if (!f || f.pacifiedAt !== undefined || stripStubborn(state.seed)) return "";
  if (f.tribute < TRIBUTE_TO_PACIFY || f.respect < RESPECT_TO_PACIFY) return "";
  f.pacifiedAt = state.time;
  f.stage = 0;
  log(state, "discovery", "The strip-fleet stands down. Their ships go dark one by one, and a single pulse comes across the channel: enough. Whatever they wanted from you, they have it. The hunt is over.");
  return " The fleet goes quiet: they've stood down.";
}

export interface StripStanding {
  respect: number;
  tribute: number;
  pacified: boolean;
  /** Known once tribute or respect has passed the bar with no peace: they're the stubborn kind. */
  stubbornKnown: boolean;
}

export function stripStanding(state: GameState): StripStanding | null {
  const f = state.stripFleet;
  if (!f || !stripUniverse(state.seed)) return null;
  const stubborn = stripStubborn(state.seed);
  return {
    respect: f.respect,
    tribute: f.tribute,
    pacified: f.pacifiedAt !== undefined,
    stubbornKnown: stubborn && (f.tribute >= TRIBUTE_TO_PACIFY || f.respect >= RESPECT_TO_PACIFY),
  };
}

// --- the hunt ----------------------------------------------------------------------------------------

/** How much of the hunt a day passes, at this career's pressure (0 with the hunt off). */
function timeRate(state: GameState): number {
  const years = HUNT_YEARS[timePressureOf(state)];
  return years ? TIME_SHARE / (years * (YEAR / DAY)) : 0;
}

/** How loud a fold is: hops close to the Intrepid are loudest. By the fold's midpoint, 0.5–1.5. */
export function foldLoudness(from: Vec2, to: Vec2): number {
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  return Math.max(0.5, Math.min(1.5, 1.6 - dist(mid, INTREPID_POS) / 8));
}

/** The hunt a fold adds: its wake, louder near home. */
export function foldWake(state: GameState, from: Vec2, to: Vec2): number {
  const years = HUNT_YEARS[timePressureOf(state)];
  if (!years) return 0;
  return ((1 - TIME_SHARE) / (years * FOLDS_PER_YEAR)) * (foldLoudness(from, to) / NORMAL_LOUDNESS);
}

/** Time passes: the hunt creeps on. Called from advanceTime. */
export function tickHunt(state: GameState, minutes: number): void {
  if (!huntOn(state)) return;
  const f = stripState(state) as StripFleetState;
  advanceHunt(state, f, timeRate(state) * (minutes / DAY));
}

/** A fold: its wake adds to the hunt. */
export function huntOnFold(state: GameState, from: Vec2, to: Vec2): void {
  if (!huntOn(state)) return;
  advanceHunt(state, stripState(state) as StripFleetState, foldWake(state, from, to));
}

const STAGE_TEXT = [
  "Freebooter pilots report strange hulls far out in the dark, closer to the charted stars than anything should be. The star map marks where they were seen.",
  "Helm warns every captain: the strip-fleet's scouts are following fold wakes toward the Intrepid. The council sits late, and the clans are frightened. Every fold near home is a beacon.",
  "Strip-fleet scouts are stopping ships in the charted systems now. Drive them off and report them to Helm: every one that reports back brings the fleet closer.",
  "Final warning from Helm: the long-range array has the strip-fleet itself on approach. The council has weeks, not months.",
];

function advanceHunt(state: GameState, f: StripFleetState, amount: number): void {
  if (amount <= 0 || f.arrivedAt !== undefined) return;
  f.hunt = Math.min(1, f.hunt + amount);
  while (f.stage < HUNT_STAGES.length && f.hunt >= (HUNT_STAGES[f.stage] as number)) {
    log(state, "warning", STAGE_TEXT[f.stage] as string);
    f.stage++;
  }
  if (f.hunt >= 1) f.arrivedAt = state.time;
}

/** Docking at the Intrepid: Helm acts on every scout report, and the hunt slips back. */
export function stripOnDocked(state: GameState): void {
  const f = state.stripFleet;
  if (!f || f.reports <= 0 || !huntOn(state)) return;
  const push = f.reports * HELM_REPORT_PUSH;
  f.hunt = Math.max(0, f.hunt - push);
  log(state, "info", `Helm takes your report${f.reports === 1 ? "" : "s"} on the strip-fleet's scouts and moves patrols to the lanes they were watching. It buys some time.`);
  f.reports = 0;
}

/** Where the scouts were last seen, for the star map: from their star toward the Intrepid as the hunt closes. */
export function scoutSighting(state: GameState, world: World): Vec2 | null {
  const f = state.stripFleet;
  const p = stripPlace(world);
  if (!f || !p || !huntOn(state) || f.stage < 1) return null;
  const from = world.galaxy.systems.find((s) => s.id === p.systemId)?.pos ?? INTREPID_POS;
  const k = Math.min(0.95, f.hunt);
  return { x: from.x + (INTREPID_POS.x - from.x) * k, y: from.y + (INTREPID_POS.y - from.y) * k };
}

/** Have they reached the Intrepid? (The career ends: Shattered Dreams.) */
export function stripArrived(state: GameState): boolean {
  return state.stripFleet?.arrivedAt !== undefined && !stripPacified(state);
}

/** For the UI: the hunt as a share, and what stage it's at. */
export function huntStatus(state: GameState): { share: number; stage: number } | null {
  if (!huntOn(state) || !state.stripFleet) return null;
  return { share: state.stripFleet.hunt, stage: state.stripFleet.stage };
}
