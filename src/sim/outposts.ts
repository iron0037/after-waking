/**
 * The clans' outposts (AW-23): small, permanent establishments on planet surfaces. Where they stand
 * comes from the seed alone, like the stars, so careers already under way get them too and nothing
 * already generated moves. How many there are is a universe setting (0–7, default 3); the seed picks
 * which clans. Each clan settles where it would want to be: the Lyceum on a living world, the Diggers
 * on the richest ground, the Freebooters somewhere out of the way, and so on.
 */
import { COMMODITIES } from "../data/commodities";
import { OUTPOST_TYPES } from "../data/outposts";
import { CLAN_NAMES, type ClanId } from "../data/ship";
import type { Body } from "./bodies";
import { lanePirateActivity } from "./combat";
import { landingAccess } from "./environment";
import { BEST_LANDING_RATINGS, STARTER_LANDING_RATINGS } from "./landing";
import { distanceLy, type StarSystem } from "./galaxy";
import { tierOf, type RepTier } from "./reputation";
import { rngFor } from "./rng";
import { outpostCountOf } from "./settings";
import type { GameState } from "./state";
import { dist, type Vec2 } from "./units";
import { hexDistance } from "./hex";
import type { World } from "./world";

export interface Outpost {
  id: string;
  clan: ClanId;
  /** "research station", "pirate's den" ... */
  kind: string;
  name: string;
  systemId: string;
  bodyId: string;
  region: number;
  /** The landing pad, planet-wide: the ship sets down here. */
  pad: Vec2;
  population: number;
}

/** Clans in the order the seed considers them; the first N get an outpost. */
const CLANS: ClanId[] = ["lyceum", "freebooters", "diggers", "exchange", "covenant", "midshipmen", "helm"];

interface Candidate {
  sys: StarSystem;
  body: Body;
  ly: number;
}

const gentle = (b: Body) => b.gravityG <= 1.3 && b.pressureAtm <= 2.5;

/** Outposts stand only where someone could set down. */
const BEST_RATINGS = BEST_LANDING_RATINGS;
const oreValue = (b: Body) => Object.entries(b.resources).reduce((v, [id, r]) => v + (r ?? 0) * (COMMODITIES[id as keyof typeof COMMODITIES]?.basePrice ?? 0), 0);

/** How much a clan wants to settle here; 0 means never. */
function appeal(clan: ClanId, c: Candidate, world: World, isolation: number): number {
  const { sys, body, ly } = c;
  switch (clan) {
    case "lyceum":
      // A living world, the nearer the better.
      return body.life && !sys.home ? (ly <= 15 ? 2 : 1) : 0;
    case "freebooters":
      // Out of the way: uncharted, past the busy lanes but still where the raiders work.
      return !sys.charted && !sys.home && ly >= 10 && ly <= 22 ? 1 + isolation : 0;
    case "diggers":
      // The richest ground within reach.
      return sys.home ? 0 : (oreValue(body) / 100) * (ly <= 14 ? 1 : 0.4);
    case "exchange":
      // A busy charted lane, an easy landing.
      return sys.charted ? (gentle(body) ? 2 : 0.3) / (1 + ly / 4) : 0;
    case "covenant":
      // Dead, airless and quiet, toward the edge.
      return !sys.home && body.pressureAtm < 0.01 && body.gravityG <= 1 ? ly : 0;
    case "midshipmen":
      // On the main routes: a charted system, a fold or so out, with a solid place to build.
      return sys.charted && !sys.home ? (gentle(body) ? 1.5 : 0.5) / (1 + Math.abs(ly - 9) / 3) : 0;
    case "helm":
      // Where the raiders are worst.
      return sys.charted && !sys.home ? lanePirateActivity(world, sys.id) * (gentle(body) ? 1.5 : 1) * 10 : 0;
  }
}

/** Gen 10 (AW-357): outposts within a new captain's reach, outside 10 ly and on worlds needing upgrades only rarely. */
export const OUTPOST_REACH_LY = 10;
const FAR_FACTOR = 0.12;
const NEEDS_GEAR_FACTOR = 0.08;

const isMeadow = (b: Body) => b.nickname === "the Meadow";

/**
 * How much a clan wants to settle here, from world generation 10 (AW-357): every clan but the Freebooters keeps to the
 * charted stars and strongly prefers ones within OUTPOST_REACH_LY, on a world a stock freighter can land on. The Lyceum
 * watches the Meadow, usually from a neighboring world and now and then from the Meadow itself.
 */
function appeal10(clan: ClanId, c: Candidate, world: World, isolation: number, meadowSystem: string | null): number {
  const { sys, body, ly } = c;
  const reach = landingAccess(body, STARTER_LANDING_RATINGS).ok ? 1 : NEEDS_GEAR_FACTOR;
  // The dens stay hidden: uncharted, past the busy lanes. They still want a pad any freighter can use.
  if (clan === "freebooters") return !sys.charted && !sys.home && ly >= 10 && ly <= 22 ? (1 + isolation) * reach : 0;
  if (!sys.charted && !sys.home) return 0;
  const near = ly <= OUTPOST_REACH_LY ? 1 : FAR_FACTOR;
  return clanAppeal10(clan, c, world, meadowSystem) * near * reach;
}

function clanAppeal10(clan: ClanId, c: Candidate, world: World, meadowSystem: string | null): number {
  const { sys, body, ly } = c;
  switch (clan) {
    case "lyceum":
      // The Meadow competes with its neighbors on equal terms, so it's the station's site about one time in five.
      if (sys.id === meadowSystem) return 2.6;
      return body.life && !sys.home ? 2 : 0;
    case "diggers":
      return sys.home ? 0 : oreValue(body) / 100;
    case "exchange":
      return (gentle(body) ? 2 : 0.3) / (1 + ly / 4);
    case "covenant":
      // Dead, airless and quiet: away from the raiders, toward the edge of near space.
      return !sys.home && body.pressureAtm < 0.01 && body.gravityG <= 1 ? (1 + ly / OUTPOST_REACH_LY) / (1 + lanePirateActivity(world, sys.id) * 10) : 0;
    case "midshipmen":
      return !sys.home ? (gentle(body) ? 1.5 : 0.5) / (1 + Math.abs(ly - 8) / 3) : 0;
    case "helm":
      return !sys.home ? (0.05 + lanePirateActivity(world, sys.id)) * (gentle(body) ? 1.5 : 1) * 10 : 0;
    case "freebooters":
      return 0;
  }
}

const cache = new WeakMap<World, readonly Outpost[]>();

/** Every outpost in this universe, by the seed (empty with the setting at 0). */
export function outposts(world: World): readonly Outpost[] {
  const hit = cache.get(world);
  if (hit) return hit;
  const seed = world.seed;
  const n = outpostCountOf(seed);
  const order = [...CLANS];
  const shuffle = rngFor(seed, "outpost-clans");
  for (let i = order.length - 1; i > 0; i--) {
    const j = shuffle.int(0, i);
    [order[i], order[j]] = [order[j] as ClanId, order[i] as ClanId];
  }
  const candidates: Candidate[] = [];
  for (const sys of world.galaxy.systems) {
    const ly = distanceLy(world.galaxy, "intrepid", sys.id);
    for (const body of world.system(sys.id).bodies) if (body.regions > 0 && landingAccess(body, BEST_RATINGS).ok) candidates.push({ sys, body, ly });
  }
  // How far each star is from its nearest neighbor, in ly (the den likes lonely stars).
  const isolation = new Map(
    world.galaxy.systems.map((s) => [s.id, Math.min(...world.galaxy.systems.filter((o) => o.id !== s.id).map((o) => dist(o.pos, s.pos)))]),
  );
  const meadowSystem = world.galaxy.systems.find((s) => s.home && world.system(s.id).bodies.some(isMeadow))?.id ?? null;
  const used = new Set<string>(); // "bodyId#region": one outpost to a region
  const out: Outpost[] = [];
  for (const clan of order.slice(0, n)) {
    const rng = rngFor(seed, "outpost", clan);
    let best: { c: Candidate; score: number } | null = null;
    for (const c of candidates) {
      const free = Array.from({ length: c.body.regions }, (_, r) => r).some((r) => !used.has(`${c.body.id}#${r}`));
      if (!free) continue;
      // A little seeded variety, so the same kind of world doesn't always win; clans would rather not crowd one
      // star, and the most crushing worlds (beyond what a Bulker can face) are a last resort, not a first choice.
      const crowded = out.some((o) => o.systemId === c.sys.id) ? 0.6 : 1;
      const brutal = c.body.pressureAtm > 15 || c.body.gravityG > 2.2 ? 0.4 : 1;
      const iso = isolation.get(c.sys.id) ?? 0;
      const want = world.gen >= 10 ? appeal10(clan, c, world, iso, meadowSystem) : appeal(clan, c, world, iso);
      const score = want * crowded * brutal * rng.range(0.75, 1.25);
      if (score > 0 && (!best || score > best.score)) best = { c, score };
    }
    if (!best) continue;
    const { sys, body } = best.c;
    const regions = Array.from({ length: body.regions }, (_, r) => r).filter((r) => !used.has(`${body.id}#${r}`));
    const region = regions[rng.int(0, regions.length - 1)] as number;
    used.add(`${body.id}#${region}`);
    const type = OUTPOST_TYPES[clan];
    out.push({
      id: `outpost-${clan}`,
      clan,
      kind: type.kind,
      name: rngFor(seed, "outpost-name", clan).pick(type.names),
      systemId: sys.id,
      bodyId: body.id,
      region,
      pad: world.surface(body.id).landing(region),
      population: Math.round(rng.int(type.population[0], type.population[1]) / 5) * 5,
    });
  }
  cache.set(world, out);
  return out;
}

export function outpostById(world: World, id: string): Outpost | undefined {
  return outposts(world).find((o) => o.id === id);
}

/** The outpost in this region of this world, if any. */
export function outpostAt(world: World, bodyId: string, region: number): Outpost | undefined {
  return outposts(world).find((o) => o.bodyId === bodyId && o.region === region);
}

/** Where an outpost's buildings stand: beside its landing pad, so a ship has room to set down. */
export function outpostSite(pad: Vec2): Vec2 {
  return { x: pad.x + 3, y: pad.y };
}

/** A known outpost whose buildings cover this hex (they span about three hexes), if any (AW-260). */
export function outpostOnHex(state: GameState, world: World, bodyId: string, hex: Vec2): Outpost | null {
  return knownOutposts(state, world).find((o) => o.bodyId === bodyId && hexDistance(outpostSite(o.pad), hex) <= 1) ?? null;
}

/**
 * Whether the captain knows the outpost is there. Every clan's outpost is on the Intrepid's charts
 * except the pirate's den: you find that by visiting its system, or the Freebooters tell you once
 * they count you a friend.
 */
export function outpostKnown(state: GameState, o: Outpost): boolean {
  if (o.clan !== "freebooters") return true;
  if (state.visitedSystems.includes(o.systemId)) return true;
  const tier = tierOf(state, "freebooters");
  return tier === "friendly" || tier === "trusted";
}

/** Landing clearance at a pirate's den, by your Freebooter standing (AW-23). */
export const DEN_CLEARANCE: Record<RepTier, number> = { hostile: 0, cool: 0.25, neutral: 0.5, friendly: 0.8, trusted: 1 };

export function denClearanceChance(state: GameState): number {
  return DEN_CLEARANCE[tierOf(state, "freebooters")];
}

/** The outposts the captain knows of. */
export function knownOutposts(state: GameState, world: World): Outpost[] {
  return outposts(world).filter((o) => outpostKnown(state, o));
}

/** "Linnaeus Station, a Lyceum research station" */
export function outpostTitle(o: Outpost): string {
  const clan = CLAN_NAMES[o.clan];
  return `${o.name}, ${/^[AEIOU]/.test(clan) ? "an" : "a"} ${clan} ${o.kind}`;
}
