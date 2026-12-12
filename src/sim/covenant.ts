/**
 * The Covenant's clue trail toward the Awaken ending (AW-25). Clues go into a dossier: some come
 * from finds (folded plicite, song moss, what the Awaken-path perks notice), others from the
 * Covenant's errands, accepted at the Intrepid. Content lives in src/data/clues.ts.
 */
import { changeRep } from "./reputation";
import { CLUES, CLUES_BY_ID, CLUES_FOR_FINALE, ERRANDS, ERRANDS_BY_KIND, FINALE_TEXT, FULL_DOSSIER_TEXT, type Clue, type ClueId, type ErrandDef, type ErrandKind } from "../data/clues";
import { INTREPID_POS } from "./galaxy";
import { bodySpecies } from "./surface";
import { effectiveStats, hasPerk } from "./perks";
import { fail, ok, type Result } from "./result";
import { rngFor } from "./rng";
import { bondClan } from "./sentiment";
import { advanceTime, log, type GameState } from "./state";
import { dist, HOUR, YEAR } from "./units";
import type { World } from "./world";

export interface ErrandState {
  status: "active" | "done";
  /** The target star, for errands done in a system. */
  systemId?: string;
  /** Folds made when the recorder came aboard. */
  foldsAtStart?: number;
  /** The stars the recorder has folded into (AW-336): each one a separate reading. */
  stars?: string[];
  /** Readings carried over from a save made before the recorder counted stars. */
  carried?: number;
  /** When it was done (AW-335). */
  doneAt?: number;
}

/** Different stars the recorder has to fold into. */
export const RECORDER_FOLDS = 3;

// --- clues ------------------------------------------------------------------------------------

export function hasClue(state: GameState, id: ClueId): boolean {
  return (state.clues ?? []).some((c) => c.id === id);
}

export function clueCount(state: GameState): number {
  return (state.clues ?? []).length;
}

/**
 * Add a clue to the dossier (once). Each one deepens the Awaken path: the Archive starts to read
 * strangely, and once the dossier is thick enough the Covenant says where every thread leads.
 * Returns the clue if it was new.
 */
export function awardClue(state: GameState, id: ClueId): Clue | null {
  const clue = CLUES_BY_ID.get(id);
  if (!clue || hasClue(state, id)) return null;
  // A captain who turned the Covenant down (AW-337) keeps what they find to themselves.
  if (covenantPath(state) === "declined") {
    if (!(state.withheldClues ?? []).includes(id)) {
      (state.withheldClues ??= []).push(id);
      log(state, "info", `${clue.found} Somebody on the Concourse would have wanted to hear about it. You don't tell them.`);
    }
    return null;
  }
  state.clues ??= [];
  state.clues.push({ id, t: state.time });
  state.awakening = state.clues.length;
  log(state, "discovery", `Covenant dossier: ${clue.title}. ${clue.found}`);
  if (state.clues.length === 1) {
    log(state, "info", "Word gets around: a Covenant listener would like a quiet word next time you're aboard the Intrepid.");
  }
  // A few clues in, the ship's own journal starts to slip.
  if (state.clues.length === 3 && !state.futureLog) {
    state.futureLog = { t: state.time + Math.round(2.3 * YEAR), text: `Folded home and docked with the Intrepid. The Covenant was waiting at the airlock.` };
    log(state, "info", "The journal's index won't sort. One entry keeps jumping back to the top of the log.");
  }
  if (state.clues.length >= CLUES_FOR_FINALE && !state.awakenFinale) {
    state.awakenFinale = state.time;
    log(state, "discovery", FINALE_TEXT);
  }
  if (state.clues.length === CLUES.length) log(state, "discovery", FULL_DOSSIER_TEXT);
  return clue;
}

export interface DossierEntry {
  clue: Clue;
  foundAt: number | null;
}

/** The dossier: every clue, found or not (unfound ones show only their hint). */
export function dossier(state: GameState): DossierEntry[] {
  const found = new Map((state.clues ?? []).map((c) => [c.id, c.t] as const));
  return CLUES.map((clue) => ({ clue, foundAt: found.get(clue.id) ?? null }));
}

/** Has the Covenant told you where the trail leads? */
export function awakenFinaleReached(state: GameState): boolean {
  return state.awakenFinale !== undefined;
}

// --- the invitation (AW-337) -------------------------------------------------------------------

/** Trust the Covenant gives a captain who takes up the dossier, and takes from one who won't. Lyceum and Helm feel it the other way (CLAN_TIES). */
export const JOIN_TRUST = 15;
export const DECLINE_TRUST = -25;

/**
 * Where the captain stands with the Covenant's dossier: null until they answer the invitation. A save from before
 * the invitation that already took an errand counts as joined; one with only clues gets the invitation.
 */
export function covenantPath(state: GameState): "joined" | "declined" | null {
  if (state.covenantPath) return state.covenantPath;
  return Object.keys(state.errands ?? {}).length > 0 ? "joined" : null;
}

export interface CovenantInvitation {
  /** Covenant captains are handed the dossier; nobody asks them. */
  insider: boolean;
  title: string;
  paragraphs: string[];
}

/** The listener's approach, the first time the Covenant has an errand for this captain (aboard the Intrepid). */
export function covenantInvitation(state: GameState, world: World): CovenantInvitation | null {
  if (covenantPath(state) !== null || state.location.kind !== "intrepid") return null;
  if (!ERRANDS.some((def) => errandOpen(state, def))) return null;
  if (!covenantErrandsRaw(state, world).length) return null;
  const name = state.captain.name;
  if (state.captain.clan === "covenant") {
    return {
      insider: true,
      title: "The dossier",
      paragraphs: [
        `The eldest listener finds you at the back of the Concourse, the way she found you when you were small. She sets a battered folder on the table between you. Your mother's handwriting is on the first page, and her mother's before that.`,
        "\"Thirty years we've listened, and every year it sounds less like noise. The plicite is too clean. The folds are too tidy. There's a hum on a world that no one from Earth ever saw, and it's in a tuning our great-grandparents argued about.\"",
        `"You fly now, ${name}. So it's yours. Fill it, and we'll tell you where it leads."`,
      ],
    };
  }
  return {
    insider: false,
    title: "A quiet word",
    paragraphs: [
      "A woman in a faded Covenant shawl slides into the seat across from you on the Concourse, and doesn't order anything.",
      "\"You fly. You see more of this place than any of us ever will. So tell me: does it ever feel arranged to you? The plicite exactly where we need it. The folds burning exactly what the formula says. The Lyceum says that's physics. We say it's a stage.\"",
      "\"We keep a dossier: every crack anyone's found in the set. We'd like you to add to it. We pay for errands, and we pay better for the truth. The Lyceum won't like it, and Helm will think less of you. But you'll know.\"",
      "She waits. If you say no, she won't ask again.",
    ],
  };
}

/** Take up the Covenant's dossier, or turn it down for good (AW-337). */
export function answerCovenant(state: GameState, world: World, join: boolean): Result<"joined" | "declined"> {
  const invite = covenantInvitation(state, world);
  if (!invite) return fail("Nobody from the Covenant is waiting on an answer.");
  if (invite.insider && !join) return fail("The dossier is already yours.");
  state.covenantPath = join ? "joined" : "declined";
  state.covenantAnsweredAt = state.time;
  if (invite.insider) {
    log(state, "discovery", "The eldest listener handed you the Covenant's dossier. It's yours to fill now.");
  } else if (join) {
    changeRep(state, "covenant", JOIN_TRUST, "Took up the Covenant's dossier");
    bondClan(state, "covenant", 5);
    log(state, "discovery", "You agreed to help the Covenant fill their dossier. The listener smiled for the first time, and paid for both drinks.");
  } else {
    changeRep(state, "covenant", DECLINE_TRUST, "Turned the Covenant down");
    bondClan(state, "covenant", -10);
    log(state, "info", "You told the Covenant's listener no. She nodded once, stood, and was gone into the crowd. They won't ask again.");
  }
  return ok(state.covenantPath);
}

// --- leads for Covenant captains (AW-338) ----------------------------------------------------

export interface CovenantLead {
  clue: ClueId;
  systemId: string;
  bodyId: string;
  text: string;
}

const leadCache = new WeakMap<World, { moss: { systemId: string; bodyId: string } | null; plicite: { systemId: string; bodyId: string } | null }>();

/** The nearest living world where song moss grows, and the richest plicite world within 16 ly of the Intrepid: fixed for the seed. */
function leadSites(world: World): { moss: { systemId: string; bodyId: string } | null; plicite: { systemId: string; bodyId: string } | null } {
  const cached = leadCache.get(world);
  if (cached) return cached;
  const systems = world.galaxy.systems
    .map((s) => ({ s, d: dist(s.pos, INTREPID_POS) }))
    .sort((a, b) => a.d - b.d);
  let moss: { systemId: string; bodyId: string } | null = null;
  let plicite: { systemId: string; bodyId: string; score: number } | null = null;
  for (const { s, d } of systems) {
    for (const b of world.system(s.id).bodies) {
      if (!moss && b.life && b.regions > 0 && bodySpecies(world.seed, b).includes("song moss")) moss = { systemId: s.id, bodyId: b.id };
      const p = b.resources.plicite ?? 0;
      if (!s.home && b.regions > 0 && p > 0 && d <= 16) {
        const score = p / (1 + d / 6);
        if (!plicite || score > plicite.score) plicite = { systemId: s.id, bodyId: b.id, score };
      }
    }
  }
  const out = { moss, plicite: plicite ? { systemId: plicite.systemId, bodyId: plicite.bodyId } : null };
  leadCache.set(world, out);
  return out;
}

/** What the elders tell a Covenant captain about the two clues luck rarely turns up (until they're found). */
export function covenantLeads(state: GameState, world: World): CovenantLead[] {
  if (state.captain.clan !== "covenant" || covenantPath(state) !== "joined") return [];
  const { moss, plicite } = leadSites(world);
  const name = (systemId: string, bodyId: string) => `${world.body(bodyId).body.name} (at ${world.galaxy.systems.find((s) => s.id === systemId)?.name ?? "a far star"})`;
  const out: CovenantLead[] = [];
  if (moss && !hasClue(state, "song-moss"))
    out.push({ clue: "song-moss", ...moss, text: `A listener's grandfather heard the moss hum on ${name(moss.systemId, moss.bodyId)}. Land and look for it among the plants.` });
  if (plicite && !hasClue(state, "folded-plicite"))
    out.push({ clue: "folded-plicite", ...plicite, text: `In the first year, the plicite cores from ${name(plicite.systemId, plicite.bodyId)} came up strange. Drill there and watch what comes up.` });
  return out;
}

/** Drilling plicite on the elders' lead world turns up specimens more often, and the folded kind most of all. */
export function plicitLeadBoost(state: GameState, world: World, bodyId: string): number {
  return covenantLeads(state, world).some((l) => l.clue === "folded-plicite" && l.bodyId === bodyId) ? 3 : 1;
}

// --- finds ------------------------------------------------------------------------------------

/** A compendium find may be evidence. Called by recordFind. */
export function noticeFind(state: GameState, kind: string, id: string): void {
  if (kind === "gem" && id === "folded-plicite") awardClue(state, "folded-plicite");
  if (kind === "flora" && id === "song-moss") awardClue(state, "song-moss");
}

/** Anomaly Theory (science): a scan sometimes shows a world tiled like a floor. One body in four. */
export function noticeScan(state: GameState, bodyId: string): void {
  if (hasPerk(state, "anomaly-theory") && rngFor(state.seed, "seams", bodyId).next() < 0.25) awardClue(state, "seams");
}

/** Sixth Sense (captain): the first look at a landing site sometimes catches a seam. About one region in three. */
export function noticeLanding(state: GameState, bodyId: string, region: number): void {
  // A Covenant listener (AW-103) hears it now and then on its own.
  const chance = Math.max(hasPerk(state, "sixth-sense") ? 0.35 : 0, effectiveStats(state).seamSense);
  if (chance > 0 && rngFor(state.seed, "seams-landing", bodyId, region).next() < chance) awardClue(state, "seams");
}

/** Listening Post (comms): arriving at an uncharted star sometimes catches the signal. One in four. */
export function noticeArrival(state: GameState, world: World, systemId: string): void {
  recorderOnArrival(state, world, systemId);
  const sys = world.galaxy.systems.find((s) => s.id === systemId);
  if (!sys || sys.charted) return;
  if (hasPerk(state, "listening-post") && rngFor(state.seed, "signal", systemId).next() < 0.25) awardClue(state, "signal");
}

// --- the card (AW-335) ---------------------------------------------------------------------------

export interface ClueCard {
  kicker: string;
  title: string;
  /** What was found, then what the Covenant makes of it. */
  text: string;
  /** The pay for an errand, and what's next on the trail. */
  next: string;
}

/** The card for a clue just added to the dossier: the find, the Covenant's reading, the pay, and what comes next. */
export function clueCard(state: GameState, world: World, id: ClueId): ClueCard | null {
  const clue = CLUES_BY_ID.get(id);
  if (!clue || !hasClue(state, id)) return null;
  const n = clueCount(state);
  const errand = ERRANDS.find((e) => e.clue === id && state.errands?.[e.kind]?.status === "done");
  const pay = errand
    ? errand.kind === "recorder"
      ? `A listener met you at the airlock, took the recorder, and counted out ${errand.stipend.toLocaleString()} cr.`
      : `Your report went to the Covenant by tight-beam, and ${errand.stipend.toLocaleString()} cr came back within the hour.`
    : "";
  const finale = state.awakenFinale === state.time && n === CLUES_FOR_FINALE;
  const waiting = covenantErrands(state, world).some((o) => !o.state);
  const onward = finale
    ? "The dossier is thick enough: the Covenant has marked the edge of the Verge on your charts (see the dossier)."
    : n >= CLUES.length
      ? "Every page of the dossier is full. Whatever waits past the edge of the Verge will have the whole story from you."
      : waiting
        ? "The listeners have another errand for you aboard the Intrepid."
        : n < CLUES_FOR_FINALE
          ? `${CLUES_FOR_FINALE - n} more and the Covenant will tell you where every thread leads.`
          : `${CLUES.length - n} clue${CLUES.length - n === 1 ? "" : "s"} still missing from the dossier.`;
  return {
    kicker: `${errand ? `Errand done: ${fill(errand.title, world, state.errands?.[errand.kind]?.systemId ?? null)}` : "The Covenant's dossier"} · clue ${n} of ${CLUES.length}`,
    title: clue.title,
    text: `${clue.found}\n\n${clue.covenant}`,
    next: [pay, onward].filter(Boolean).join(" "),
  };
}

// --- the future log ---------------------------------------------------------------------------

/** Report the impossible journal entry to the Covenant. */
export function reportFutureLog(state: GameState): Result<Clue> {
  if (!state.futureLog) return fail("Nothing in the journal looks out of place.");
  if (covenantPath(state) === "declined") return fail("You turned the Covenant down.");
  if (hasClue(state, "future-log")) return fail("The Covenant already has it.");
  const clue = awardClue(state, "future-log") as Clue;
  return ok(clue);
}

// --- errands ----------------------------------------------------------------------------------

/** Where each in-system errand points: fixed for the seed. */
export function errandTarget(state: GameState, world: World, kind: ErrandKind): string | null {
  const systems = world.galaxy.systems.filter((s) => !s.home);
  const want =
    kind === "missing-world"
      ? systems.filter((s) => s.charted && dist(s.pos, INTREPID_POS) >= 5 && dist(s.pos, INTREPID_POS) <= 14)
      : kind === "listen"
        ? systems.filter((s) => !s.charted && dist(s.pos, INTREPID_POS) >= 8 && dist(s.pos, INTREPID_POS) <= 18)
        : [];
  if (want.length === 0) return null;
  const pick = rngFor(state.seed, "errand", kind).int(0, want.length - 1);
  return (want[pick] ?? want[0])!.id;
}

export interface ErrandOffer {
  def: ErrandDef;
  title: string;
  ask: string;
  systemId: string | null;
  state: ErrandState | null;
}

function fill(text: string, world: World, systemId: string | null): string {
  const name = systemId ? (world.galaxy.systems.find((s) => s.id === systemId)?.name ?? "a far star") : "";
  return text.replaceAll("{star}", name);
}

/**
 * The Covenant's errands you can see: offered once you've enough clues (Covenant captains are
 * offered the first at once; everyone else after their first clue or a few trips), plus those
 * under way or done.
 */
export function covenantErrands(state: GameState, world: World): ErrandOffer[] {
  // Nothing until the captain has answered the invitation (AW-337), and nothing ever for one who said no.
  return covenantPath(state) === "joined" ? covenantErrandsRaw(state, world) : [];
}

/** Is this errand on offer yet? Covenant captains get the recorder at once; everyone else after a clue or a few trips. */
function errandOpen(state: GameState, def: ErrandDef): boolean {
  const insider = state.captain.clan === "covenant";
  return def.kind === "recorder" ? insider || clueCount(state) >= 1 || state.stats.folds >= 6 : clueCount(state) >= def.afterClues;
}

function covenantErrandsRaw(state: GameState, world: World): ErrandOffer[] {
  const out: ErrandOffer[] = [];
  for (const def of ERRANDS) {
    const st = state.errands?.[def.kind] ?? null;
    if (!st && !errandOpen(state, def)) continue;
    const systemId = st?.systemId ?? errandTarget(state, world, def.kind);
    if (def.kind !== "recorder" && !systemId) continue;
    out.push({ def, title: fill(def.title, world, systemId), ask: fill(def.ask, world, systemId), systemId, state: st });
  }
  return out;
}

export function acceptErrand(state: GameState, world: World, kind: ErrandKind): Result<ErrandOffer> {
  if (state.location.kind !== "intrepid") return fail("The Covenant's listeners meet you aboard the Intrepid.");
  const offer = covenantErrands(state, world).find((o) => o.def.kind === kind);
  if (!offer) return fail("The Covenant has nothing like that for you yet.");
  if (offer.state) return fail(offer.state.status === "done" ? "Already done." : "Already under way.");
  state.errands ??= {};
  state.errands[kind] = kind === "recorder" ? { status: "active", foldsAtStart: state.stats.folds, stars: [] } : { status: "active", systemId: offer.systemId ?? undefined };
  log(state, "trade", `Agreed to a Covenant errand: ${offer.title}.`);
  return ok({ ...offer, state: state.errands[kind] ?? null });
}

/**
 * Readings the recorder has taken so far: one per different star it has folded into (AW-336). A save from before
 * it counted stars keeps the folds it had (up to two), so the last reading always needs a new star.
 */
export function recorderFolds(state: GameState): number {
  const st = state.errands?.recorder;
  if (!st || st.status !== "active") return 0;
  if (!st.stars) return Math.min(RECORDER_FOLDS - 1, state.stats.folds - (st.foldsAtStart ?? state.stats.folds));
  return Math.min(RECORDER_FOLDS, st.stars.length + (st.carried ?? 0));
}

/** The stars the recorder has read, by name. */
export function recorderStars(state: GameState, world: World): string[] {
  return (state.errands?.recorder?.stars ?? []).map((id) => world.galaxy.systems.find((s) => s.id === id)?.name ?? id);
}

/** A fold into a star the recorder hasn't seen adds a reading. Called on arrival. */
function recorderOnArrival(state: GameState, world: World, systemId: string): void {
  const st = state.errands?.recorder;
  if (!st || st.status !== "active") return;
  if (!st.stars) {
    st.carried = recorderFolds(state);
    st.stars = [];
  }
  if (world.galaxy.systems.find((s) => s.id === systemId)?.home || st.stars.includes(systemId)) return;
  st.stars.push(systemId);
  const n = recorderFolds(state);
  log(state, "info", n >= RECORDER_FOLDS ? "The Covenant's recorder has its three readings. Take it back to the Intrepid." : `The Covenant's recorder took a reading here (${n} of ${RECORDER_FOLDS}).`);
}

function completeErrand(state: GameState, kind: ErrandKind): Clue | null {
  const def = ERRANDS_BY_KIND.get(kind) as ErrandDef;
  const st = state.errands?.[kind];
  if (!st || st.status !== "active") return null;
  st.status = "done";
  st.doneAt = state.time;
  state.credits += def.stipend;
  state.stats.earned += def.stipend;
  bondClan(state, "covenant", 5);
  changeRep(state, "covenant", 6, `Ran the Covenant's errand: ${def.title.replace("{star}", "a far star")}`);
  const clue = awardClue(state, def.clue);
  const covenant = CLUES_BY_ID.get(def.clue)?.covenant ?? "";
  log(state, "trade", `The Covenant pays ${def.stipend.toLocaleString()} cr for the errand. ${covenant}`);
  return clue;
}

/** Docking with the Intrepid: hand the recorder back once it has seen its folds. */
export function covenantOnDocked(state: GameState): void {
  if (state.errands?.recorder?.status === "active" && recorderFolds(state) >= RECORDER_FOLDS) completeErrand(state, "recorder");
}

/** The in-system errand that can be done here, if any (for the system view's action). */
export function errandHere(state: GameState, world: World): ErrandOffer | null {
  const loc = state.location;
  if (loc.kind !== "space") return null;
  return covenantErrands(state, world).find((o) => o.state?.status === "active" && o.systemId === loc.systemId && o.def.action) ?? null;
}

/** Do the Covenant's task in this system: search the empty orbit, or listen for the signal. */
export function doErrand(state: GameState, world: World): Result<Clue | null> {
  if (state.encounter) return fail("A raider has you under its guns.");
  const here = errandHere(state, world);
  if (!here) return fail("The Covenant has asked for nothing here.");
  advanceTime(state, (here.def.hours ?? 4) * HOUR);
  return ok(completeErrand(state, here.def.kind));
}

/**
 * Where the missing world should be, for drawing its empty lane in the system view: the widest gap
 * between neighboring orbits (in the middle, geometrically), or just beyond the outermost world.
 */
export function ghostOrbitAU(world: World, systemId: string): number {
  const orbits = world.system(systemId).bodies.map((b) => b.orbitAU).filter((a) => a > 0).sort((a, b) => a - b);
  if (orbits.length === 0) return 1;
  let best = (orbits[orbits.length - 1] as number) * 1.6;
  let widest = 0;
  for (let i = 1; i < orbits.length; i++) {
    const lo = orbits[i - 1] as number;
    const hi = orbits[i] as number;
    if (hi / lo > widest) {
      widest = hi / lo;
      best = Math.sqrt(lo * hi);
    }
  }
  return widest >= 1.6 ? best : (orbits[orbits.length - 1] as number) * 1.6;
}

/**
 * What the listeners mutter once their errands are done and the dossier is still thin (AW-202): a
 * nudge toward one unfound clue, in their own oblique words. It changes every few weeks.
 */
export function covenantWhisper(state: GameState): string | null {
  if (clueCount(state) >= CLUES_FOR_FINALE || covenantPath(state) !== "joined") return null;
  const errandsDone = ERRANDS.every((e) => state.errands?.[e.kind]?.status === "done");
  if (!errandsDone) return null;
  const open = WHISPERS.filter(([id]) => !hasClue(state, id) && (id !== "future-log" || state.futureLog));
  if (open.length === 0) return null;
  const pick = Math.floor(state.time / (21 * 24 * 60)) % open.length;
  return (open[pick] as (typeof WHISPERS)[number])[1];
}

const WHISPERS: readonly (readonly [ClueId, string])[] = [
  ["future-log", "\"Captains never read their own logs. They should. Some entries are in a hurry to be written.\""],
  ["song-moss", "\"Somewhere on a mild world there is a moss that hums. Bring us a sample. Mind the note it sings.\""],
  ["folded-plicite", "\"Drill enough plicite and one day a core comes up folded. The Lyceum will want it. We want it more.\""],
  ["seams", "\"Look at the ground long enough, from orbit or on foot, and you'll see where it was laid down. Some people are born with the eye for it. Some learn.\""],
  ["signal", "\"Out past the charted stars the static isn't all static. A trained ear at the comms desk hears it.\""],
];
