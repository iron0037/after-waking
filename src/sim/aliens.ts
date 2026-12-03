/**
 * First contact (AW-279, docs/aliens.md): one alien species per playthrough, at a single outpost on a far uncharted
 * star. Finding it is three steps with verbs the game already has: arriving in the system makes them obvious (their
 * ships, a hail nobody can parse), a standard scan shows which world carries an artificial signal, and a detailed
 * survey of that world marks the region. Hints are optional nudges toward the star: a rumor on long shore leave or a
 * long trip home, the Covenant's listeners, and specimens the Lyceum finds out of place.
 *
 * Talking builds understanding (0–100): each conversation takes hours, goes faster with a good comms officer, and
 * leaves a recording the Lyceum's linguists can work on. Understanding opens topics; reputation (what they think of
 * you) rises with new topics and shared star charts.
 */
import { BASE_STATS } from "../data/ship";
import { SPECIES, type AlienTopic, type Species, type SpeciesId } from "../data/aliens";
import { fuelPriceFor } from "./actions";
import { awardXp, levelForXp, officerAt } from "./crew";
import { effectiveStats } from "./perks";
import { landingAccess } from "./environment";
import { distanceLy } from "./galaxy";
import { outposts } from "./outposts";
import { clanRefuses } from "./reputation";
import { fail, ok, type Result } from "./result";
import { rngFor } from "./rng";
import { universeOf } from "./settings";
import { advanceTime, log, type GameState } from "./state";
import { DAY, HOUR, type Vec2 } from "./units";
import type { World } from "./world";

export interface AlienState {
  species: SpeciesId;
  /** When each step of finding them happened. */
  systemSeen?: number;
  signalSeen?: number;
  regionKnown?: number;
  met?: number;
  /** 0–100: how much of their language the crew can follow. */
  understanding: number;
  /** -100–100: what they think of you. */
  rep: number;
  /** Topics raised at least once. */
  topics: string[];
  /** Systems whose charts they've been given. */
  shared: string[];
  /** Conversations recorded and not yet handed to the Lyceum. */
  recordings: number;
  /** Hints heard (rumor, covenant, lyceum). */
  hints: string[];
}

/** Hours a conversation takes. */
export const TALK_HOURS = 6;
/** Hours to go over the charts with them. */
export const CHARTS_HOURS = 2;
/** Understanding needed before they'll take charts. */
export const CHARTS_AT = 25;
/** Recordings the ship can keep before the oldest are overwritten. */
export const MAX_RECORDINGS = 10;
/** What the Lyceum pays for a recording, and what its linguists add to the crew's understanding. */
export const RECORDING_PAY = 400;
export const RECORDING_UNDERSTANDING = 3;
/** Their plicite costs this much over the Intrepid's price: they haven't much to spare. */
export const ALIEN_FUEL_MARKUP = 1.6;

// --- where they are -------------------------------------------------------------------------------

export interface AlienPlace {
  species: SpeciesId;
  systemId: string;
  bodyId: string;
  region: number;
  pad: Vec2;
}

const placeMemo = new WeakMap<World, AlienPlace | null>();

/** Are there aliens in this universe? On unless the new-game setting turned them off. */
export function aliensOn(seed: number): boolean {
  return universeOf(seed).aliens !== false;
}

/**
 * Where the species lives in this universe: one outpost at a far uncharted star with no clan outpost, on a world the
 * stock ship can set down on (no seas, nothing a freighter can't land on). Null with aliens off.
 */
export function alienPlace(world: World): AlienPlace | null {
  if (placeMemo.has(world)) return placeMemo.get(world) ?? null;
  let out: AlienPlace | null = null;
  if (aliensOn(world.seed)) {
    const g = world.galaxy;
    const taken = new Set(outposts(world).map((o) => o.systemId));
    const uncharted = g.systems.filter((s) => !s.charted && !s.home && !taken.has(s.id)).map((s) => ({ s, ly: distanceLy(g, "intrepid", s.id) }));
    uncharted.sort((a, b) => b.ly - a.ly || a.s.id.localeCompare(b.s.id));
    const landable = (id: string) =>
      world.system(id).bodies.filter((b) => b.regions >= 4 && !b.sea && b.kind !== "ocean" && b.kind !== "terrestrial" && landingAccess(b, BASE_STATS.ratings).ok);
    // The far third of the uncharted stars, then any of them.
    const far = uncharted.slice(0, Math.max(1, Math.ceil(uncharted.length / 3)));
    const rng = rngFor(world.seed, "aliens");
    for (const pool of [far, uncharted]) {
      const options = pool.filter(({ s }) => landable(s.id).length > 0);
      if (options.length === 0) continue;
      const { s } = options[rng.int(0, options.length - 1)]!;
      const bodies = landable(s.id);
      const body = bodies[rng.int(0, bodies.length - 1)]!;
      const region = rng.int(0, body.regions - 1);
      out = { species: "remnant", systemId: s.id, bodyId: body.id, region, pad: world.surface(body.id).landing(region) };
      break;
    }
  }
  placeMemo.set(world, out);
  return out;
}

export function speciesOf(world: World): Species | null {
  const p = alienPlace(world);
  return p ? SPECIES[p.species] : null;
}

function alienState(state: GameState, world: World): AlienState | null {
  const p = alienPlace(world);
  if (!p) return null;
  state.aliens ??= { species: p.species, understanding: 0, rep: 0, topics: [], shared: [], recordings: 0, hints: [] };
  return state.aliens;
}

const sysName = (world: World, id: string) => world.galaxy.systems.find((s) => s.id === id)?.name ?? id;

// --- finding them ------------------------------------------------------------------------------------

/** Folding into a system: theirs makes itself known at once. */
export function aliensOnArrival(state: GameState, world: World, systemId: string): void {
  const p = alienPlace(world);
  if (!p || p.systemId !== systemId) return;
  const a = alienState(state, world) as AlienState;
  if (a.systemSeen !== undefined) return;
  a.systemSeen = state.time;
  const sp = SPECIES[p.species];
  log(
    state,
    "discovery",
    `Ships on the scope at ${sysName(world, systemId)} that aren't human: slow, bright, nothing like any clan's hull. One of them hails, in a pattern ` +
      `of light and tone that none of your instruments can parse. ${sp.name === "the Remnant" ? "Someone aboard calls them the Remnant, and it sticks." : ""} ` +
      `Their traffic runs to and from one of the worlds here: a standard scan should show which.`,
  );
  awardXp(state, "comms", 20);
}

/** A standard scan of their world shows the signal. */
export function aliensOnScan(state: GameState, world: World, bodyId: string): void {
  const p = alienPlace(world);
  if (!p || p.bodyId !== bodyId) return;
  const a = alienState(state, world) as AlienState;
  if (a.signalSeen !== undefined) return;
  a.signalSeen = state.time;
  log(state, "discovery", `An artificial signal from the surface of ${world.body(bodyId).body.name}: steady, structured, and not human. A detailed survey would pin down where.`);
}

/** A detailed survey of their world marks the region. */
export function aliensOnSurvey(state: GameState, world: World, bodyId: string): void {
  const p = alienPlace(world);
  if (!p || p.bodyId !== bodyId) return;
  const a = alienState(state, world) as AlienState;
  a.signalSeen ??= state.time;
  if (a.regionKnown !== undefined) return;
  a.regionKnown = state.time;
  log(state, "discovery", `The survey pins the signal to region ${p.region + 1} of ${world.body(bodyId).body.name}: lights, and something built. Land there.`);
}

/** Is the ship landed in their region? */
export function alienOutpostHere(state: GameState, world: World): AlienPlace | null {
  const p = alienPlace(world);
  const loc = state.location;
  if (!p || loc.kind !== "surface" || loc.bodyId !== p.bodyId) return null;
  const surface = world.surface(loc.bodyId);
  const ship = loc.ship ?? surface.landing(loc.region);
  return (surface.regionAt(ship.x, ship.y) ?? loc.region) === p.region ? p : null;
}

/** Landing in their region: first contact, face to face. */
export function aliensOnLanding(state: GameState, world: World, bodyId: string, region: number): void {
  const p = alienPlace(world);
  if (!p || p.bodyId !== bodyId || p.region !== region) return;
  const a = alienState(state, world) as AlienState;
  a.systemSeen ??= state.time;
  a.signalSeen ??= state.time;
  a.regionKnown ??= state.time;
  if (a.met !== undefined) return;
  a.met = state.time;
  a.rep += 5;
  const sp = SPECIES[p.species];
  log(
    state,
    "discovery",
    `First contact. You set down beside ${sp.outpostName}, as the crew have started calling it: a cluster of tall, softly lit shapes, older than anything ` +
      `humans have built out here. Figures come out to meet the ship, and wait. Enter it from the toolbar.`,
  );
  awardXp(state, "captain", 60);
  awardXp(state, "comms", 40);
}

// --- talking ----------------------------------------------------------------------------------------

/** The comms officer's level, which speeds learning the language (0 with nobody at the desk). */
function commsLevel(state: GameState): number {
  const o = officerAt(state, "comms");
  return o ? levelForXp(o.xp ?? 0) : 0;
}

/** Topics open at this understanding. */
export function openTopics(state: GameState, world: World): AlienTopic[] {
  const sp = speciesOf(world);
  const u = state.aliens?.understanding ?? 0;
  return sp ? sp.topics.filter((t) => t.at <= u) : [];
}

/** The next topic still out of reach, for the screen's "keep talking" hint. */
export function nextTopic(state: GameState, world: World): AlienTopic | null {
  const sp = speciesOf(world);
  const u = state.aliens?.understanding ?? 0;
  return sp?.topics.find((t) => t.at > u) ?? null;
}

/** Understanding a conversation adds: more with a better comms officer, less as the easy words run out, half for old ground. */
export function talkGain(state: GameState, topicId: string): number {
  const u = state.aliens?.understanding ?? 0;
  const base = (3 + 1.2 * commsLevel(state)) * Math.max(0.1, 1 - u / 110);
  return Math.round(base * ((state.aliens?.topics ?? []).includes(topicId) ? 0.5 : 1) * 10) / 10;
}

/** Talk with them about a topic: hours of patient work, a little more of the language, and a recording. */
export function talkWithAliens(state: GameState, world: World, topicId: string): Result<string> {
  if (!alienOutpostHere(state, world)) return fail("They're not here.");
  const a = alienState(state, world) as AlienState;
  const topic = openTopics(state, world).find((t) => t.id === topicId);
  if (!topic) return fail("You haven't the words for that yet.");
  const gain = talkGain(state, topicId);
  const first = !a.topics.includes(topicId);
  advanceTime(state, TALK_HOURS * HOUR);
  a.understanding = Math.min(100, Math.round((a.understanding + gain) * 10) / 10);
  a.recordings = Math.min(MAX_RECORDINGS, a.recordings + 1);
  awardXp(state, "comms", first ? 15 : 6);
  if (first) {
    a.topics.push(topicId);
    a.rep = Math.min(100, a.rep + 2);
    log(state, "discovery", `${topic.title}: ${topic.text}`);
  } else log(state, "info", `${TALK_HOURS} more hours on "${topic.title.toLowerCase()}". The crew follow a little more of it.`);
  return ok(first ? topic.text : `You go over "${topic.title.toLowerCase()}" again. Understanding +${gain}.`);
}

/** Star charts they haven't had: every system the captain has visited. */
export function chartsToShare(state: GameState): string[] {
  const shared = new Set(state.aliens?.shared ?? []);
  return state.visitedSystems.filter((id) => !shared.has(id));
}

/** Give them the charts of every system you've seen that they haven't: they have none of their own. */
export function shareCharts(state: GameState, world: World): Result<number> {
  if (!alienOutpostHere(state, world)) return fail("They're not here.");
  const a = alienState(state, world) as AlienState;
  if (a.understanding < CHARTS_AT) return fail("You can't yet make them understand what the charts are.");
  const fresh = chartsToShare(state);
  if (fresh.length === 0) return fail("They have every chart you've got.");
  advanceTime(state, CHARTS_HOURS * HOUR);
  a.shared.push(...fresh);
  a.rep = Math.min(100, a.rep + fresh.length);
  a.understanding = Math.min(100, Math.round((a.understanding + fresh.length * 0.5) * 10) / 10);
  log(state, "discovery", `You go over the charts of ${fresh.length} system${fresh.length === 1 ? "" : "s"} with them. They study each one for a long time.`);
  return ok(fresh.length);
}

/** Their plicite price: dear, and a little less dear the better they think of you. */
export function alienFuelPrice(state: GameState): number {
  const rep = state.aliens?.rep ?? 0;
  return Math.round(fuelPriceFor(state) * ALIEN_FUEL_MARKUP * (1 - Math.min(0.3, Math.max(0, rep) / 200)));
}

/** Their plicite, from the first landing on: nobody needs words to know what a fuel line is for. */
export function buyAlienFuel(state: GameState, world: World, units: number): Result<number> {
  if (!alienOutpostHere(state, world)) return fail("They're not here.");
  const room = effectiveStats(state).fuelCapacity - state.ship.fuel;
  const price = alienFuelPrice(state);
  const n = Math.min(Math.floor(units), Math.floor(room), Math.floor(state.credits / price));
  if (n <= 0) return fail(room < 1 ? "Tanks are full." : "You can't afford any fuel.");
  state.ship.fuel += n;
  state.credits -= n * price;
  log(state, "trade", `They pump ${n} units of plicite aboard for ${(n * price).toLocaleString()} cr (${price} cr a unit). How they value credits is anyone's guess.`);
  return ok(n);
}

/** The Lyceum's linguists take the recordings: credits, and a little more of the language. At the Intrepid. */
export function handInRecordings(state: GameState): Result<number> {
  const a = state.aliens;
  if (state.location.kind !== "intrepid") return fail("The Lyceum's linguists are aboard the Intrepid.");
  if (!a || a.recordings <= 0) return fail("No recordings aboard.");
  if (clanRefuses(state, "lyceum")) return fail("The Lyceum won't deal with you.");
  const n = a.recordings;
  const pay = n * RECORDING_PAY;
  a.recordings = 0;
  a.understanding = Math.min(100, a.understanding + n * RECORDING_UNDERSTANDING);
  state.credits += pay;
  state.stats.earned += pay;
  log(state, "trade", `The Lyceum's linguists take ${n} recording${n === 1 ? "" : "s"} of ${SPECIES[a.species].name} and pay ${pay.toLocaleString()} cr. They send back notes your comms officer pores over.`);
  return ok(pay);
}

// --- hints ------------------------------------------------------------------------------------------

function heard(state: GameState, world: World, kind: string): boolean {
  return (state.aliens?.hints ?? []).includes(kind) || (alienState(state, world)?.systemSeen ?? undefined) !== undefined;
}

/** The charted star nearest theirs: what a rumor is told against. */
function landmark(world: World, systemId: string): string {
  const g = world.galaxy;
  const charted = g.systems.filter((s) => s.charted && !s.home);
  const near = charted.sort((a, b) => distanceLy(g, a.id, systemId) - distanceLy(g, b.id, systemId))[0];
  return near?.name ?? "the charted stars";
}

function addHint(state: GameState, world: World, kind: string, text: string): void {
  const a = alienState(state, world) as AlienState;
  a.hints.push(kind);
  log(state, "info", text);
}

/** Long shore leave (a week or more at an outpost), or a long trip home: someone has a story about lights out there. */
export function aliensRumor(state: GameState, world: World, chance: number): void {
  const p = alienPlace(world);
  if (!p || heard(state, world, "rumor")) return;
  if (rngFor(state.seed, "alien-rumor", Math.floor(state.time / DAY)).next() >= chance) return;
  addHint(
    state,
    world,
    "rumor",
    `Over drinks, a prospector swears there are lights out past ${landmark(world, p.systemId)} where no human ship goes: "Moving lights. Ships, and not ours."`,
  );
}

/** Docking at the Intrepid: a long trip earns a rumor now and then; a Covenant contact gets the listeners' fix. */
export function aliensOnDocked(state: GameState, world: World, awayDays: number): void {
  const p = alienPlace(world);
  if (!p) return;
  if (awayDays >= 60) aliensRumor(state, world, 0.25);
  // The Covenant listen to everything: once they know you (a clue in the dossier), they share what they hear.
  if ((state.clues ?? []).length >= 1 && !heard(state, world, "covenant")) {
    const g = world.galaxy;
    const decoy = g.systems.filter((s) => !s.charted && !s.home && s.id !== p.systemId).sort((a, b) => distanceLy(g, a.id, p.systemId) - distanceLy(g, b.id, p.systemId))[0];
    const names = [sysName(world, p.systemId), decoy?.name].filter(Boolean).sort();
    addHint(
      state,
      world,
      "covenant",
      `A Covenant listener catches your sleeve at the airlock: "There's a voice out near ${names.join(" or ")}. Not static, not human. We thought you'd want to know."`,
    );
  }
}

/** Specimens sold to the Lyceum: flora from near their star doesn't belong where it was found. */
export function aliensOnSpecimens(state: GameState, world: World, bodyIds: string[]): void {
  const p = alienPlace(world);
  if (!p || heard(state, world, "lyceum")) return;
  const g = world.galaxy;
  const near = bodyIds.some((id) => {
    const sys = id.split(".")[0] ?? "";
    return sys !== p.systemId && g.systems.some((s) => s.id === sys) && distanceLy(g, sys, p.systemId) <= 8;
  });
  if (!near) return;
  addHint(
    state,
    world,
    "lyceum",
    `The Lyceum's botanists flag one of your specimens: it doesn't belong where you found it. "Carried there," they say, "from somewhere near ${landmark(world, p.systemId)}, and not by us."`,
  );
}
