/**
 * A New Home (AW-312, docs/aliens.md phase 2): the Remnant's friendly ending.
 *
 * 1. Their past: once the crew understand the "past" topic, the Velesh ask about the colonies they lost, and name the
 *    stars. A standard scan of the right world there shows worked stone and marks the region; on the surface the
 *    site is marked, and the rover digs the relic out.
 * 2. Relics returned to the Echo: each tells a piece of their history, and opens what they'll talk about (the
 *    "fragments" topic needs one relic, "the Intrepid" all three).
 * 3. Their test: a relic from their dead homeworld, farther out, on a world a stock ship can't set down on.
 * 4. Its return names the garden world they meant to reach and never did. Survey it in detail.
 * 5. The council aboard the Intrepid: a majority of the clans must back the move. The Covenant always warns it's a
 *    trap. Win the vote and the Velesh carry the Intrepid there (src/sim/ending.ts, "newhome").
 */
import { BASE_STATS, type ClanId } from "../data/ship";
import { alienOutpostHere, alienPlace, type AlienState } from "./aliens";
import { awardXp } from "./crew";
import { landingAccess } from "./environment";
import { distanceLy } from "./galaxy";
import { hexDistance } from "./hex";
import { BEST_LANDING_RATINGS } from "./landing";
import { findPath } from "./pathfinding";
import { CLAN_IDS, reputation } from "./reputation";
import { fail, ok, type Result } from "./result";
import { rngFor } from "./rng";
import { TERRAIN_INFO } from "./surface";
import { advanceTime, log, type GameState } from "./state";
import { DAY, HOUR, type Vec2 } from "./units";
import type { Body } from "./bodies";
import type { World } from "./world";

export type RelicId = "colony-1" | "colony-2" | "colony-3" | "homeworld";
export const COLONY_RELICS: readonly RelicId[] = ["colony-1", "colony-2", "colony-3"];

export interface RelicSite {
  id: RelicId;
  systemId: string;
  bodyId: string;
  region: number;
  /** The hex where it's buried, planet-wide. */
  spot: Vec2;
}

export interface NewHomePlaces {
  colonies: RelicSite[];
  homeworld: RelicSite;
  /** The world they meant to reach: fit to live on. */
  garden: { systemId: string; bodyId: string };
}

/** What the captain has done toward A New Home; lives in AlienState.home. */
export interface NewHomeState {
  /** When they asked about the colonies, and about the homeworld. */
  colonyAsk?: number;
  homeAsk?: number;
  /** Relic worlds whose ruins a scan has shown. */
  seen: RelicId[];
  /** Dug up and aboard, or already handed back. */
  found: RelicId[];
  returned: RelicId[];
  gardenNamed?: number;
  gardenSurveyed?: number;
  /** The last time the council voted it down. */
  councilFailedAt?: number;
}

/** Hours to dig a relic out. */
export const DIG_HOURS = 4;
/** Light-years from their star to look for colonies, widening if this Verge is sparse. */
const COLONY_RANGE = 10;
/** Days before the council will hear it again after a failed vote. */
export const COUNCIL_RETRY_DAYS = 30;
/** Reputation a clan needs to vote for the move: friendly. */
export const COUNCIL_YES_REP = 20;

/** Each relic's piece of their history, told when it comes home. */
export const RELIC_STORY: Record<RelicId, { title: string; text: string }> = {
  "colony-1": {
    title: "A city of glass",
    text: "The shard holds a picture in its grain: a city of glass under a red sun, and a word they haven't said aloud in longer than they can count. Their own world's name. They pass the shard from hand to hand and say it, over and over, in light.",
  },
  "colony-2": {
    title: "The leaving",
    text: "Carved lines, worn almost smooth: a fleet of ships rising, and behind them a star going dark. \"We did not lose our history,\" your comms officer translates, slowly. \"We left it behind, and then forgot we had.\"",
  },
  "colony-3": {
    title: "The sleepers",
    text: "A record of sleepers: rows of the Velesh lying still in long halls, carried somewhere they didn't choose, and waking. Your crew go quiet. It looks a great deal like a cryodeck.",
  },
  homeworld: {
    title: "The map",
    text: "The last relic is a map. Their dead world, and beside it, bright, a world they meant to reach and never did. They show you where it lies. \"It was to be our home,\" your comms officer translates. \"Make it yours. We will help you carry your great ship there.\"",
  },
};

// --- where it all is -------------------------------------------------------------------------------

const placesMemo = new WeakMap<World, NewHomePlaces | null>();

/** Open ground in the region, a short drive from where a ship sets down, reachable without climbing. */
function siteSpot(world: World, bodyId: string, region: number, tag: string): Vec2 {
  const surface = world.surface(bodyId);
  const landing = surface.landing(region);
  const o = surface.origin(region);
  const rng = rngFor(world.seed, "relic-spot", tag);
  for (let tries = 0; tries < 400; tries++) {
    const c = { x: o.x + rng.int(2, 45), y: o.y + rng.int(2, 45) };
    const d = hexDistance(c, landing);
    if (d < (tries < 300 ? 5 : 3) || d > (tries < 300 ? 14 : 24)) continue;
    if (surface.regionAt(c.x, c.y) !== region) continue;
    const t = surface.terrainAt(c.x, c.y);
    if (t === null || TERRAIN_INFO[t].passable !== "yes") continue;
    if (findPath(surface, landing, c, false)) return c;
  }
  return landing;
}

const solid = (b: Body) => b.regions >= 3 && !b.sea && b.kind !== "ocean" && (b.surface === "solid" || b.surface === "ice");

/** How fit a world is to live on: 0 for never, higher for kinder. */
function gardenScore(b: Body): number {
  if (b.regions <= 0 || b.surface === "none") return 0;
  // Earthlike first; a hard world only if there's nothing kinder (the Velesh can help with the rest).
  const kindBase: Partial<Record<Body["kind"], number>> = { terrestrial: 10, ocean: 9, desert: 3, ice: 2 };
  const base = kindBase[b.kind];
  if (base === undefined) return 0;
  let s = base + (b.life ? 4 : 0);
  s -= Math.abs(b.tempC - 15) / 15;
  s -= Math.abs(b.gravityG - 1) * 2;
  s -= Math.abs(Math.log10(Math.max(0.01, b.pressureAtm))) * 2;
  s -= b.radiation + (b.chemistry === "inert" ? 0 : 2);
  return Math.max(0.01, s);
}

/**
 * The places of A New Home in this universe: three colony worlds near their star (a stock ship can land), their
 * homeworld farther out (it can't, without better gear), and the garden. Null without the Remnant.
 */
export function newHomePlaces(world: World): NewHomePlaces | null {
  if (placesMemo.has(world)) return placesMemo.get(world) ?? null;
  const alien = alienPlace(world);
  let out: NewHomePlaces | null = null;
  if (alien && alien.species === "remnant") {
    const g = world.galaxy;
    const rng = rngFor(world.seed, "new-home");
    const used = new Set<string>([alien.systemId]);
    const bodiesOf = (id: string) => world.system(id).bodies;
    // The garden: the kindest world anywhere outside the home systems.
    let garden: NewHomePlaces["garden"] | null = null;
    let best = 0;
    for (const sys of g.systems) {
      if (sys.home || sys.id === alien.systemId) continue;
      for (const b of bodiesOf(sys.id)) {
        const fit = gardenScore(b);
        if (fit <= 0) continue;
        const sc = fit + (sys.charted ? 0 : 0.5);
        if (sc > best) {
          best = sc;
          garden = { systemId: sys.id, bodyId: b.id };
        }
      }
    }
    if (garden) used.add(garden.systemId);
    // The homeworld: far out, on a world only better gear can reach (failing that, any hard world far out).
    const far = g.systems
      .filter((s) => !s.charted && !s.home && !used.has(s.id))
      .sort((a, b) => distanceLy(g, "intrepid", b.id) - distanceLy(g, "intrepid", a.id) || a.id.localeCompare(b.id));
    const harsh = (b: Body) => solid(b) && !landingAccess(b, BASE_STATS.ratings).ok && landingAccess(b, BEST_LANDING_RATINGS).ok;
    const easy = (b: Body) => solid(b) && landingAccess(b, BASE_STATS.ratings).ok;
    let home: { systemId: string; body: Body } | null = null;
    for (const pick of [harsh, easy]) {
      for (const s of far) {
        const b = bodiesOf(s.id).find(pick);
        if (b) {
          home = { systemId: s.id, body: b };
          break;
        }
      }
      if (home) break;
    }
    if (home) used.add(home.systemId);
    // The colonies: worlds a stock ship can land on near their star, widening if the Verge is sparse.
    const colonySystems: { systemId: string; body: Body }[] = [];
    for (const range of [COLONY_RANGE, COLONY_RANGE * 1.6, Infinity]) {
      const near = g.systems
        .filter((s) => !s.home && !used.has(s.id) && distanceLy(g, alien.systemId, s.id) <= range)
        .map((s) => s.id)
        .sort();
      for (let i = near.length - 1; i > 0; i--) {
        const j = rng.int(0, i);
        [near[i], near[j]] = [near[j] as string, near[i] as string];
      }
      for (const id of near) {
        if (colonySystems.length >= COLONY_RELICS.length) break;
        const b = bodiesOf(id).find(easy);
        if (!b) continue;
        colonySystems.push({ systemId: id, body: b });
        used.add(id);
      }
      if (colonySystems.length >= COLONY_RELICS.length) break;
    }
    if (garden && home && colonySystems.length === COLONY_RELICS.length) {
      const site = (id: RelicId, systemId: string, body: Body): RelicSite => {
        const region = rngFor(world.seed, "relic-region", id).int(0, body.regions - 1);
        return { id, systemId, bodyId: body.id, region, spot: siteSpot(world, body.id, region, id) };
      };
      out = {
        colonies: colonySystems.map((c, i) => site(COLONY_RELICS[i] as RelicId, c.systemId, c.body)),
        homeworld: site("homeworld", home.systemId, home.body),
        garden,
      };
    }
  }
  placesMemo.set(world, out);
  return out;
}

export function relicSite(world: World, id: RelicId): RelicSite | null {
  const p = newHomePlaces(world);
  if (!p) return null;
  return id === "homeworld" ? p.homeworld : (p.colonies.find((c) => c.id === id) ?? null);
}

const sysName = (world: World, id: string) => world.galaxy.systems.find((s) => s.id === id)?.name ?? id;

function homeState(a: AlienState): NewHomeState {
  a.home ??= { seen: [], found: [], returned: [] };
  return a.home;
}

/** The relics they've asked for so far. */
export function relicsAsked(state: GameState): RelicId[] {
  const h = state.aliens?.home;
  if (!h) return [];
  return [...(h.colonyAsk !== undefined ? COLONY_RELICS : []), ...(h.homeAsk !== undefined ? (["homeworld"] as RelicId[]) : [])];
}

export function relicsReturned(state: GameState): number {
  return state.aliens?.home?.returned.length ?? 0;
}

// --- the asks ------------------------------------------------------------------------------------

/** A relic world already scanned before they asked: its ruins show at once. */
function seeIfScanned(state: GameState, world: World, h: NewHomeState, ids: readonly RelicId[]): void {
  for (const id of ids) {
    const s = relicSite(world, id);
    if (s && state.scannedBodies.includes(s.bodyId) && !h.seen.includes(id)) h.seen.push(id);
  }
}

/**
 * What they ask next, once you understand enough: the colonies after "past" is told; the homeworld after "the
 * Intrepid" is told and every colony relic is home. Called after a conversation and after relics are returned.
 */
export function newHomeAsks(state: GameState, world: World): void {
  const a = state.aliens;
  const p = newHomePlaces(world);
  if (!a || !p) return;
  const h = homeState(a);
  if (h.colonyAsk === undefined && a.topics.includes("past")) {
    h.colonyAsk = state.time;
    seeIfScanned(state, world, h, COLONY_RELICS);
    const stars = [...new Set(p.colonies.map((c) => sysName(world, c.systemId)))].join(", ");
    log(
      state,
      "discovery",
      `The Velesh ask about the worlds they lost. Their old colonies, as near as your comms officer can make it out, circled ${stars}. ` +
        "Whatever is left of them is buried: a standard scan of the right world should show worked stone. Bring back what you find.",
    );
  }
  if (h.homeAsk === undefined && a.topics.includes("intrepid") && COLONY_RELICS.every((id) => h.returned.includes(id))) {
    h.homeAsk = state.time;
    seeIfScanned(state, world, h, ["homeworld"]);
    const s = p.homeworld;
    log(
      state,
      "discovery",
      `The Velesh have one more thing to ask, and they ask it carefully. Their first world, the dead one, circles ${sysName(world, s.systemId)}, ` +
        `far out past where they dare go. Something of theirs is still there. It's a hard world to set down on: the ship may need better gear.`,
    );
  }
}

// --- finding and digging ---------------------------------------------------------------------------

/** A standard scan of a relic world, once they've asked: the ruins show, and the region with them. */
export function newHomeOnScan(state: GameState, world: World, bodyId: string): void {
  const a = state.aliens;
  if (!a?.home) return;
  for (const id of relicsAsked(state)) {
    const s = relicSite(world, id);
    if (!s || s.bodyId !== bodyId || a.home.seen.includes(id)) continue;
    a.home.seen.push(id);
    log(state, "discovery", `Worked stone under the surface of ${world.body(bodyId).body.name}, in region ${s.region + 1}: one of the Velesh's lost places. Land there.`);
  }
}

/** A detailed survey of the garden, once they've named it. */
export function newHomeOnSurvey(state: GameState, world: World, bodyId: string): void {
  const h = state.aliens?.home;
  const p = newHomePlaces(world);
  if (!h || !p || h.gardenNamed === undefined || h.gardenSurveyed !== undefined || p.garden.bodyId !== bodyId) return;
  h.gardenSurveyed = state.time;
  log(state, "discovery", gardenText(world));
}

function gardenText(world: World): string {
  const p = newHomePlaces(world) as NewHomePlaces;
  const b = world.body(p.garden.bodyId).body;
  return (
    `${b.name}, surveyed: ${Math.round(b.tempC)} °C, ${b.gravityG.toFixed(2)} g, air you could almost breathe${b.life ? ", and life already" : ""}. ` +
    "The science officer reads the numbers twice. It's the world the Velesh promised. Put it to the council aboard the Intrepid."
  );
}

/** Relic sites marked in the region the ship is landed in: seen, not yet dug up. */
export function relicSitesHere(state: GameState, world: World): RelicSite[] {
  const loc = state.location;
  const h = state.aliens?.home;
  if (!h || loc.kind !== "surface") return [];
  return h.seen
    .filter((id) => !h.found.includes(id))
    .map((id) => relicSite(world, id))
    .filter((s): s is RelicSite => !!s && s.bodyId === loc.bodyId && s.region === loc.region);
}

/** The relic under the rover (or the ship), if any. */
export function relicHere(state: GameState, world: World): RelicSite | null {
  const loc = state.location;
  if (loc.kind !== "surface") return null;
  const at = loc.rover ?? loc.ship;
  return relicSitesHere(state, world).find((s) => at && s.spot.x === at.x && s.spot.y === at.y) ?? null;
}

export function digBlockers(state: GameState, world: World): string[] {
  if (state.encounter) return ["You have company already."];
  if (relicSitesHere(state, world).length === 0) return ["There's nothing of theirs here."];
  if (!relicHere(state, world)) return ["Drive the rover onto the marked site."];
  return [];
}

/** Dig the relic out and stow it aboard. */
export function digRelic(state: GameState, world: World): Result<RelicId> {
  const why = digBlockers(state, world);
  if (why.length > 0) return fail(why[0] as string);
  const s = relicHere(state, world) as RelicSite;
  const h = homeState(state.aliens as AlienState);
  advanceTime(state, DIG_HOURS * HOUR);
  h.found.push(s.id);
  awardXp(state, "science", 40);
  log(state, "discovery", `Under a meter of dust, the rover's drill finds worked stone, then glass: a carved shard the size of a hand. The crew stow it aboard like something that might break.`);
  return ok(s.id);
}

/** Relics aboard, not yet handed back. */
export function relicsAboard(state: GameState): RelicId[] {
  const h = state.aliens?.home;
  return h ? h.found.filter((id) => !h.returned.includes(id)) : [];
}

/** Hand the relics back at the Echo: each tells a piece of their history. The homeworld's names the garden. */
export function returnRelics(state: GameState, world: World): Result<RelicId[]> {
  if (!alienOutpostHere(state, world)) return fail("They're not here.");
  const a = state.aliens as AlienState;
  const h = homeState(a);
  const ids = relicsAboard(state);
  if (ids.length === 0) return fail("You have nothing of theirs aboard.");
  advanceTime(state, 2 * HOUR);
  for (const id of ids) {
    h.returned.push(id);
    a.rep = Math.min(100, a.rep + (id === "homeworld" ? 15 : 8));
    log(state, "discovery", `${RELIC_STORY[id].title}: ${RELIC_STORY[id].text}`);
  }
  awardXp(state, "comms", 30 * ids.length);
  if (ids.includes("homeworld") && h.gardenNamed === undefined) {
    const p = newHomePlaces(world) as NewHomePlaces;
    h.gardenNamed = state.time;
    const b = world.body(p.garden.bodyId).body;
    log(state, "discovery", `The world on their map is ${b.name}, in ${sysName(world, p.garden.systemId)}. A detailed survey from orbit will show what it is.`);
    if ((state.surveyedBodies ?? []).includes(b.id)) {
      h.gardenSurveyed = state.time;
      log(state, "discovery", gardenText(world));
    }
  }
  newHomeAsks(state, world);
  return ok(ids);
}

// --- the council ------------------------------------------------------------------------------------

export interface CouncilVote {
  clan: ClanId;
  yes: boolean;
  why: string;
}

/** How the clans would vote today: friendly or better says yes; the Covenant always warns it's a trap. */
export function councilVotes(state: GameState): CouncilVote[] {
  return CLAN_IDS.map((clan) => {
    if (clan === "covenant") return { clan, yes: false, why: "The listeners warn it's a trap: \"Nobody gives away a world.\"" };
    const rep = reputation(state, clan);
    return rep >= COUNCIL_YES_REP
      ? { clan, yes: true, why: "They trust you enough to follow." }
      : { clan, yes: false, why: "They don't trust you enough yet: they need to think of you as friendly." };
  });
}

/** Votes needed: a majority of the clans. */
export function councilMajority(): number {
  return Math.floor(CLAN_IDS.length / 2) + 1;
}

export function councilBlockers(state: GameState, world: World): string[] {
  if (state.ending) return ["This career is over."];
  const h = state.aliens?.home;
  if (!newHomePlaces(world) || h?.gardenSurveyed === undefined) return ["There's nothing to put to the council yet."];
  if (state.location.kind !== "intrepid") return ["The council meets aboard the Intrepid."];
  if (h.councilFailedAt !== undefined && state.time - h.councilFailedAt < COUNCIL_RETRY_DAYS * DAY) {
    return [`The council voted it down. They'll hear it again in ${Math.ceil((COUNCIL_RETRY_DAYS * DAY - (state.time - h.councilFailedAt)) / DAY)} days.`];
  }
  return [];
}

/** Where A New Home stands, in a line, for the journal and the star map. Null before it starts or once it's done. */
export function newHomeHint(state: GameState, world: World): { systemId: string | null; text: string } | null {
  const p = newHomePlaces(world);
  const h = state.aliens?.home;
  if (!p || !h || state.ending) return null;
  const aboard = relicsAboard(state);
  const alien = alienPlace(world);
  if (aboard.length > 0 && alien) {
    const one = aboard.length === 1;
    return {
      systemId: alien.systemId,
      text: alienOutpostHere(state, world) ? `Return the relic${one ? "" : "s"} to them, here at the Echo.` : `Take the relic${one ? "" : "s"} aboard back to the Echo.`,
    };
  }
  for (const id of relicsAsked(state)) {
    if (h.found.includes(id)) continue;
    const s = relicSite(world, id) as RelicSite;
    const where = sysName(world, s.systemId);
    return h.seen.includes(id)
      ? { systemId: s.systemId, text: `Land on ${world.body(s.bodyId).body.name} in ${where}, region ${s.region + 1}, and dig up the relic at the marked site.` }
      : { systemId: s.systemId, text: `Scan the worlds of ${where} for worked stone: one of the Velesh's lost places.` };
  }
  if (h.gardenNamed !== undefined && h.gardenSurveyed === undefined) {
    return { systemId: p.garden.systemId, text: `Survey ${world.body(p.garden.bodyId).body.name} in ${sysName(world, p.garden.systemId)} in detail.` };
  }
  if (h.gardenSurveyed !== undefined) return { systemId: null, text: "Put A New Home to the council aboard the Intrepid: a majority of the clans must back it." };
  return null;
}

