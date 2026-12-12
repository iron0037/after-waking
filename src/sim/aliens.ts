/**
 * First contact (AW-279, docs/aliens.md): one alien species per playthrough, at a single outpost on a far uncharted
 * star. Finding it is three steps with verbs the game already has: arriving in the system makes them obvious (their
 * ships, a hail nobody can parse), a standard scan shows which world carries an artificial signal, and a detailed
 * survey of that world marks the region. Hints are optional nudges toward the star: a rumor on long shore leave or a
 * long trip home, the Covenant's listeners, and specimens the Lyceum finds out of place.
 *
 * Talking is reading them (AW-327): they show a phrase in their glyph-language and you pick what it means. A right
 * reading teaches its words; understanding is the share of their language the crew know, and it opens topics. Each
 * attempt takes hours and some of their patience; a good comms officer rules wrong readings out. Right readings leave
 * recordings the Lyceum's linguists can work on. Reputation rises with understood phrases, told topics and charts.
 */
import { BASE_STATS } from "../data/ship";
import { SPECIES, type AlienPhrase, type AlienTopic, type Species, type SpeciesId } from "../data/aliens";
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
import type { TrailLog } from "./infamy";
import { newHomeAsks, newHomeHint, type NewHomeState } from "./newhome";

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
  /** Their language (AW-327): words the crew know, phrases understood, and readings already tried, by phrase. */
  words?: string[];
  solved?: string[];
  tried?: Record<string, number[]>;
  /** Recordings the Lyceum has worked on toward its next word. */
  wordCredit?: number;
  /** A New Home (AW-312): their lost places, the relics, the garden, the council. */
  home?: NewHomeState;
  /** Their patience when last spent, and when. */
  patience?: number;
  patienceAt?: number;
}

/** Hours a conversation takes. */
export const TALK_HOURS = 6;
/** Hours to go over the charts with them. */
export const CHARTS_HOURS = 2;
/** Understanding needed before they'll take charts. */
export const CHARTS_AT = 25;
/** Recordings the ship can keep before the oldest are overwritten. */
export const MAX_RECORDINGS = 10;
/** What the Lyceum pays for a recording; its linguists work out a word for every RECORDINGS_PER_WORD of them. */
export const RECORDING_PAY = 400;
export const RECORDINGS_PER_WORD = 2;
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
  // A universe with the strip-fleet (AW-315) has no Remnant: see stripfleet.ts.
  if (aliensOn(world.seed) && universeOf(world.seed).species !== "stripfleet") {
    const landable = (id: string) =>
      world.system(id).bodies.filter((b) => b.regions >= 4 && !b.sea && b.kind !== "ocean" && b.kind !== "terrestrial" && landingAccess(b, BASE_STATS.ratings).ok);
    const picked = farAlienStar(world, "aliens", (id) => landable(id).length > 0);
    if (picked) {
      const { systemId, rng } = picked;
      const bodies = landable(systemId);
      const body = bodies[rng.int(0, bodies.length - 1)]!;
      const region = rng.int(0, body.regions - 1);
      out = { species: "remnant", systemId, bodyId: body.id, region, pad: world.surface(body.id).landing(region) };
    }
  }
  placeMemo.set(world, out);
  return out;
}

/**
 * The far star an alien species keeps to: one of the far third of the uncharted stars with no clan outpost (any of
 * them if none suits), among those `suits` allows. Returns the dice too, for picking within the system.
 */
export function farAlienStar(world: World, stream: string, suits: (systemId: string) => boolean): { systemId: string; rng: ReturnType<typeof rngFor> } | null {
  const g = world.galaxy;
  const taken = new Set(outposts(world).map((o) => o.systemId));
  const uncharted = g.systems.filter((s) => !s.charted && !s.home && !taken.has(s.id)).map((s) => ({ s, ly: distanceLy(g, "intrepid", s.id) }));
  uncharted.sort((a, b) => b.ly - a.ly || a.s.id.localeCompare(b.s.id));
  const far = uncharted.slice(0, Math.max(1, Math.ceil(uncharted.length / 3)));
  const rng = rngFor(world.seed, stream);
  for (const pool of [far, uncharted]) {
    const options = pool.filter(({ s }) => suits(s.id));
    if (options.length === 0) continue;
    return { systemId: options[rng.int(0, options.length - 1)]!.s.id, rng };
  }
  return null;
}

export function speciesOf(world: World): Species | null {
  const p = alienPlace(world);
  return p ? SPECIES[p.species] : null;
}

function alienState(state: GameState, world: World): AlienState | null {
  const p = alienPlace(world);
  if (!p) return null;
  state.aliens ??= { species: p.species, understanding: 0, rep: 0, topics: [], shared: [], recordings: 0, hints: [], words: [], solved: [] };
  migrateLanguage(state.aliens, SPECIES[p.species]);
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

// --- talking (AW-327: their language, a phrase at a time) -----------------------------------------

/** The comms officer's level, which helps read them (0 with nobody at the desk). */
function commsLevel(state: GameState): number {
  const o = officerAt(state, "comms");
  return o ? levelForXp(o.xp ?? 0) : 0;
}

/** Their language as the crew know it: the share of its words they've learned, 0–100. */
export function understandingOf(sp: Species, words: readonly string[]): number {
  return Math.round((100 * words.length) / sp.words.length);
}

/** Learn words (once each), and recompute understanding. Returns how many were new. */
function learnWords(a: AlienState, sp: Species, words: readonly string[]): number {
  a.words ??= [];
  let fresh = 0;
  for (const w of words) {
    if (a.words.includes(w)) continue;
    a.words.push(w);
    fresh++;
  }
  a.understanding = understandingOf(sp, a.words);
  return fresh;
}

/**
 * Saves from before the language (AW-327): topics already raised count as understood, and enough more words (in the
 * order the phrases teach them) to keep the understanding they had.
 */
export function migrateLanguage(a: AlienState, sp: Species): void {
  if (a.words) return;
  const had = a.understanding;
  a.words = [];
  a.solved = [];
  for (const t of sp.topics) {
    if (!a.topics.includes(t.id)) continue;
    for (const ph of t.phrases) {
      a.solved.push(ph.id);
      learnWords(a, sp, ph.words);
    }
  }
  for (const t of sp.topics) for (const ph of t.phrases) if (a.understanding < had) learnWords(a, sp, ph.words);
  a.understanding = understandingOf(sp, a.words);
}

/** Is a topic open: enough of the language, and (AW-312) enough of their relics brought home? */
function topicOpen(a: AlienState | undefined, t: AlienTopic): boolean {
  return (a?.understanding ?? 0) >= t.at && (a?.home?.returned.length ?? 0) >= (t.relics ?? 0);
}

/** Topics open now. */
export function openTopics(state: GameState, world: World): AlienTopic[] {
  const sp = speciesOf(world);
  return sp ? sp.topics.filter((t) => topicOpen(state.aliens, t)) : [];
}

/** The next topic still out of reach, for the screen's "keep talking" hint. */
export function nextTopic(state: GameState, world: World): AlienTopic | null {
  const sp = speciesOf(world);
  return sp?.topics.find((t) => !topicOpen(state.aliens, t)) ?? null;
}

/** A topic is told once every phrase in it is understood. */
export function topicDone(state: GameState, topic: AlienTopic): boolean {
  const solved = state.aliens?.solved ?? [];
  return topic.phrases.every((ph) => solved.includes(ph.id));
}

/** The next phrase of a topic still to understand, or null when it's told. */
export function nextPhrase(state: GameState, topic: AlienTopic): AlienPhrase | null {
  const solved = state.aliens?.solved ?? [];
  return topic.phrases.find((ph) => !solved.includes(ph.id)) ?? null;
}

const GLYPHS = ["◐", "◑", "◒", "◓", "◆", "◇", "◈", "▲", "△", "▼", "▽", "◀", "▶", "■", "□", "▣", "◢", "◣", "◤", "◥", "●", "○", "◎", "◉", "⬟", "⬢", "⬡", "✦", "✧", "✶", "✷", "❖", "⬖", "⬗", "⬘", "⬙"];
const GLYPH_COLORS = ["#7fe3d2", "#a8f0e4", "#c9a8ff", "#8fd0ff", "#ffd28f", "#b4f08c"];

/** Each word's glyph and color in this universe: the language looks different every Verge. */
export function glyphOf(seed: number, sp: Species, wordId: string): { glyph: string; color: string } {
  const rng = rngFor(seed, "alien-glyphs", sp.id);
  const order = [...GLYPHS];
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [order[i], order[j]] = [order[j] as string, order[i] as string];
  }
  const idx = Math.max(0, sp.words.findIndex((w) => w.id === wordId));
  return { glyph: order[idx % order.length] as string, color: GLYPH_COLORS[(idx * 7) % GLYPH_COLORS.length] as string };
}

export interface PhraseWord {
  id: string;
  glyph: string;
  color: string;
  /** The meaning, if the crew know this word. */
  gloss: string | null;
}

export interface PhraseOption {
  text: string;
  /** "tried": already guessed wrong; "struck": the comms officer rules it out. */
  status: "open" | "tried" | "struck";
}

export interface PhraseView {
  phrase: AlienPhrase;
  words: PhraseWord[];
  options: PhraseOption[];
  /** Who struck an option out, for the screen. */
  strikeBy: string | null;
}

/** The three readings of a phrase, in this universe's order. */
function readings(seed: number, ph: AlienPhrase): string[] {
  const out = [ph.meaning, ...ph.decoys];
  const rng = rngFor(seed, "alien-readings", ph.id);
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [out[i], out[j]] = [out[j] as string, out[i] as string];
  }
  return out;
}

/** The comms officer's chance to rule out a wrong reading: 8% a level, at most 60%. */
export function strikeChance(state: GameState): number {
  return Math.min(0.6, 0.08 * commsLevel(state));
}

/** A phrase as the captain sees it: its glyphs (glossed where known), and the readings still in play. */
export function phraseView(state: GameState, world: World, ph: AlienPhrase): PhraseView {
  const sp = speciesOf(world) as Species;
  const known = new Set(state.aliens?.words ?? []);
  const tried = state.aliens?.tried?.[ph.id] ?? [];
  const texts = readings(state.seed, ph);
  // Settled by the seed and how many tries this phrase has had: the same screen every time it's opened.
  const officer = officerAt(state, "comms");
  const struck =
    officer && rngFor(state.seed, "alien-strike", ph.id, tried.length).next() < strikeChance(state)
      ? texts.findIndex((t, i) => t !== ph.meaning && !tried.includes(i))
      : -1;
  return {
    phrase: ph,
    words: ph.words.map((id) => ({ id, ...glyphOf(state.seed, sp, id), gloss: known.has(id) ? (sp.words.find((w) => w.id === id)?.gloss ?? id) : null })),
    options: texts.map((text, i) => ({ text, status: tried.includes(i) ? "tried" : i === struck ? "struck" : "open" })),
    strikeBy: struck >= 0 && officer ? officer.name : null,
  };
}

/** How long they'll keep at it before they need a rest, and how fast it comes back. */
export const PATIENCE_MAX = 4;

/** Their patience now: one back for every day since it was last spent. */
export function alienPatience(state: GameState): number {
  const a = state.aliens;
  if (!a || a.patience === undefined) return PATIENCE_MAX;
  return Math.min(PATIENCE_MAX, a.patience + Math.floor((state.time - (a.patienceAt ?? state.time)) / DAY));
}

/** Hours until the next point of patience comes back (0 when full). */
export function patienceBackIn(state: GameState): number {
  const a = state.aliens;
  if (!a || alienPatience(state) >= PATIENCE_MAX) return 0;
  const since = (state.time - (a.patienceAt ?? state.time)) % DAY;
  return Math.ceil((DAY - since) / HOUR);
}

function spendPatience(state: GameState, a: AlienState): void {
  const now = alienPatience(state);
  // Keep the part of a day already waited toward the next point.
  const carried = a.patience === undefined ? 0 : (state.time - (a.patienceAt ?? state.time)) % DAY;
  a.patience = now - 1;
  a.patienceAt = state.time - (now >= PATIENCE_MAX ? 0 : carried);
}

export interface AnswerReport {
  right: boolean;
  /** Words learned from it. */
  learned: number;
  /** The topic's story, when this phrase finished it. */
  told: string | null;
}

/** Give your reading of one of their phrases (AW-327). Six hours, and a little of their patience, either way. */
export function answerPhrase(state: GameState, world: World, phraseId: string, option: number): Result<AnswerReport> {
  if (!alienOutpostHere(state, world)) return fail("They're not here.");
  const a = alienState(state, world) as AlienState;
  const sp = speciesOf(world) as Species;
  const topic = openTopics(state, world).find((t) => t.phrases.some((ph) => ph.id === phraseId));
  if (!topic) return fail("You haven't the words for that yet.");
  const ph = topic.phrases.find((x) => x.id === phraseId) as AlienPhrase;
  if ((a.solved ?? []).includes(ph.id)) return fail("You understood that one already.");
  if (alienPatience(state) <= 0) return fail(`They've withdrawn for now. They'll talk again in about ${patienceBackIn(state)} hours.`);
  const view = phraseView(state, world, ph);
  const pick = view.options[option];
  if (!pick || pick.status !== "open") return fail("That reading's already ruled out.");
  advanceTime(state, TALK_HOURS * HOUR);
  spendPatience(state, a);
  if (pick.text !== ph.meaning) {
    a.tried ??= {};
    a.tried[ph.id] = [...(a.tried[ph.id] ?? []), option];
    awardXp(state, "comms", 4);
    log(state, "info", `You try "${pick.text}" on them. They go still, then patiently say it again. Not that.`);
    return ok({ right: false, learned: 0, told: null });
  }
  a.solved = [...(a.solved ?? []), ph.id];
  const learned = learnWords(a, sp, ph.words);
  a.recordings = Math.min(MAX_RECORDINGS, a.recordings + 1);
  a.rep = Math.min(100, a.rep + 1);
  awardXp(state, "comms", 15);
  log(state, "discovery", `"${ph.meaning}" They brighten when you get it.${learned > 0 ? ` ${learned} new word${learned === 1 ? "" : "s"} for the glossary.` : ""}`);
  let told: string | null = null;
  if (topicDone(state, topic) && !a.topics.includes(topic.id)) {
    a.topics.push(topic.id);
    a.rep = Math.min(100, a.rep + 2);
    told = topic.text;
    log(state, "discovery", `${topic.title}: ${topic.text}`);
    newHomeAsks(state, world);
  }
  return ok({ right: true, learned, told });
}

/** Their language as the journal keeps it (AW-327): every word the crew know, and where it came from. */
export function languageLog(state: GameState, world: World): TrailLog | null {
  const sp = speciesOf(world);
  const a = state.aliens;
  if (!sp || !a || a.met === undefined) return null;
  const known = new Set(a.words ?? []);
  const solved = sp.topics.flatMap((t) => t.phrases).filter((ph) => (a.solved ?? []).includes(ph.id));
  const found = sp.words
    .filter((w) => known.has(w.id))
    .map((w) => {
      const from = solved.find((ph) => ph.words.includes(w.id));
      const { glyph } = glyphOf(state.seed, sp, w.id);
      return { id: w.id, title: `${glyph}  ${w.gloss}`, text: from ? `From "${from.meaning}"` : "Worked out by the Lyceum's linguists." };
    });
  const p = alienPlace(world) as AlienPlace;
  const where = `${sp.outpostName}, on ${world.body(p.bodyId).body.name} in ${sysName(world, p.systemId)}`;
  return {
    title: a.topics.includes("names") ? sp.selfName.replace(/^the /, "The ") : sp.name.replace(/^the /, "The "),
    found,
    total: sp.words.length,
    unit: "words known",
    next:
      newHomeHint(state, world)?.text ??
      (found.length < sp.words.length ? `Talk with them at ${where}. Recordings handed to the Lyceum aboard the Intrepid work out words too.` : null),
  };
}

/** Wait a day with them: patience comes back. */
export function waitWithAliens(state: GameState, world: World): Result<void> {
  if (!alienOutpostHere(state, world)) return fail("They're not here.");
  advanceTime(state, DAY);
  log(state, "info", "A day beside the Echo. The crew rest; their hosts come and go about their own business.");
  return ok(undefined);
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
  const sp = SPECIES[a.species];
  migrateLanguage(a, sp);
  a.recordings = 0;
  // The linguists work out words, the ones the crew will need next first (AW-327).
  a.wordCredit = (a.wordCredit ?? 0) + n;
  // Only from what they've been willing to say: the words of topics still closed (AW-312) stay out of reach.
  const want = sp.topics
    .filter((t) => topicOpen(a, t))
    .flatMap((t) => t.phrases.flatMap((ph) => ph.words))
    .filter((w, i, all) => all.indexOf(w) === i && !(a.words ?? []).includes(w));
  const worked = want.slice(0, Math.floor(a.wordCredit / RECORDINGS_PER_WORD));
  a.wordCredit -= worked.length * RECORDINGS_PER_WORD;
  learnWords(a, sp, worked);
  state.credits += pay;
  state.stats.earned += pay;
  const glossed = worked.map((w) => `"${sp.words.find((x) => x.id === w)?.gloss ?? w}"`);
  log(
    state,
    "trade",
    `The Lyceum's linguists take ${n} recording${n === 1 ? "" : "s"} of ${sp.name} and pay ${pay.toLocaleString()} cr.` +
      (glossed.length > 0 ? ` Their notes work out ${glossed.length === 1 ? "a word" : `${glossed.length} words`}: ${glossed.join(", ")}.` : " Their notes don't crack any new words yet."),
  );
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
