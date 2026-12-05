/**
 * Lyceum specimen jobs (AW-242). After the Meadow starter, the Lyceum posts one specimen job at a time,
 * and only one it knows can be done: the species lives on worlds the Intrepid knows (charted stars and
 * the ones you've visited) that your ship can set down on, in enough numbers to fill it. A creature job
 * is posted only if the rover's gear as fitted gives a fair chance of taking one.
 *
 * The counts are real (AW-319): every plant site and animal actually on the world, less those already
 * sampled or taken. A job names only worlds that hold the whole count, and one that can no longer be
 * done from the worlds it names is withdrawn from the board.
 */
import { CREATURES_BY_ID, CREATURES_BY_NAME } from "../data/creatures";
import { creatureAbout } from "./creatures";
import { contractSpecimens } from "./contracts";
import type { SiteKey } from "./bodysurface";
import { FLORA_BY_NAME } from "../data/catalog";
import { landingAccess } from "./environment";
import { distanceLy } from "./galaxy";
import { effectiveStats, shipSpecimenSlots } from "./perks";
import type { Rng } from "./rng";
import { speciesCaptureChance } from "./creatures";
import { SPECIMEN_PRICE } from "./actions";
import { allLandCreatures, bodySpecies, regionFlora, regionKey } from "./surface";
import type { Contract } from "./contracts";
import type { GameState } from "./state";
import type { World } from "./world";
import type { Body } from "./bodies";

/** A creature job needs at least this chance of a capture with the gear aboard. */
export const SPECIMEN_JOB_MIN_CAPTURE = 0.5;
/** The Lyceum wants this many times the specimens in reach before it posts a job. */
const FLORA_MARGIN = 2;
const FAUNA_MARGIN = 3;

export interface SpecimenOpportunity {
  species: string;
  kind: "flora" | "fauna";
  rarity: number;
  /** Specimens the Lyceum reckons are out there, on worlds you can land on. */
  available: number;
  /** Those worlds, nearest first. */
  bodyIds: string[];
  /** Light-years from the Intrepid to the nearest of them. */
  nearestLy: number;
  /** Every such world, nearest first, with how many it still holds. */
  perBody: { id: string; ly: number; n: number }[];
}

/** Where each land animal of a world starts out, by species name: the surface is built once per world and kept. */
const spawnMemo = new Map<string, Map<string, SiteKey[]>>();
function landAnimals(seed: number, world: World, body: Body): Map<string, SiteKey[]> {
  const memoKey = `${seed}:${body.id}`;
  let m = spawnMemo.get(memoKey);
  if (m) return m;
  m = new Map();
  const land = new Set(allLandCreatures(seed, body));
  const surface = world.surface(body.id);
  for (let r = 0; r < body.regions; r++) {
    for (const c of surface.creatures(r)) {
      if (!land.has(c.species)) continue;
      const name = CREATURES_BY_ID.get(c.species)?.name;
      if (!name) continue;
      const keys = m.get(name) ?? [];
      keys.push(c.key);
      m.set(name, keys);
    }
  }
  if (spawnMemo.size > 200) spawnMemo.clear();
  spawnMemo.set(memoKey, m);
  return m;
}

/** How many of each species a world still holds: plant sites not yet sampled, animals not yet taken. */
function speciesLeft(state: GameState, world: World, body: Body): Map<string, number> {
  const out = new Map<string, number>();
  if (bodySpecies(state.seed, body).length > 0) {
    for (let r = 0; r < body.regions; r++) {
      const sampled = state.regions?.[regionKey(body.id, r)]?.floraSampled ?? [];
      for (const f of regionFlora(state.seed, body, r)) if (!sampled.includes(f.id)) out.set(f.species, (out.get(f.species) ?? 0) + 1);
    }
  }
  for (const [name, keys] of landAnimals(state.seed, world, body)) {
    const n = keys.filter((k) => creatureAbout(state, body.id, k)).length;
    if (n > 0) out.set(name, (out.get(name) ?? 0) + n);
  }
  return out;
}

/** What the Lyceum could fairly ask for right now. */
export function specimenOpportunities(state: GameState, world: World): SpecimenOpportunity[] {
  const ratings = effectiveStats(state).ratings;
  const visited = new Set(state.visitedSystems);
  const found = new Map<string, SpecimenOpportunity>();
  const note = (species: string, kind: "flora" | "fauna", rarity: number, n: number, bodyId: string, ly: number) => {
    if (n <= 0) return;
    let o = found.get(species);
    if (!o) found.set(species, (o = { species, kind, rarity, available: 0, bodyIds: [], nearestLy: Infinity, perBody: [] }));
    o.available += n;
    o.perBody.push({ id: bodyId, ly, n });
  };
  for (const sys of world.galaxy.systems) {
    if (!sys.charted && !visited.has(sys.id)) continue;
    const ly = distanceLy(world.galaxy, "intrepid", sys.id);
    for (const body of world.system(sys.id).bodies) {
      if (!body.life || body.regions <= 0 || !landingAccess(body, ratings).ok) continue;
      for (const [name, n] of speciesLeft(state, world, body)) {
        const flora = FLORA_BY_NAME.get(name);
        const entry = CREATURES_BY_NAME.get(name);
        if (flora) note(name, "flora", flora.rarity, n, body.id, ly);
        else if (entry) note(name, "fauna", entry.rarity, n, body.id, ly);
      }
    }
  }
  return [...found.values()].map((o) => {
    o.perBody.sort((a, b) => a.ly - b.ly);
    return { ...o, bodyIds: o.perBody.slice(0, 3).map((b) => b.id), nearestLy: o.perBody[0]?.ly ?? 0 };
  });
}

/**
 * Can this specimen job still be done from the worlds it names (AW-319)? What's aboard that counts, plus what's
 * left on those worlds. A job for a species from anywhere (no worlds named) is always taken to be possible.
 */
export function specimenJobPossible(state: GameState, world: World, c: Contract): boolean {
  if (c.kind !== "specimens" || !c.species || !c.bodyIds?.length) return true;
  const rover = state.location.kind === "surface" ? state.location.rover?.specimens : undefined;
  let have = contractSpecimens(state.ship.specimens, c) + contractSpecimens(rover, c);
  for (const id of c.bodyIds) have += speciesLeft(state, world, world.body(id).body).get(c.species) ?? 0;
  return have >= (c.count ?? 1);
}

/** How many the Lyceum asks for: fewer of the rare ones, fewer animals than plants. */
function wanted(o: SpecimenOpportunity, rng: Rng): number {
  if (o.kind === "fauna") return o.rarity >= 3 ? 1 : o.rarity === 2 ? 2 : rng.int(2, 3);
  return o.rarity >= 3 ? rng.int(2, 3) : o.rarity === 2 ? 4 : rng.int(5, 6);
}

/**
 * A specimen job the Lyceum can fairly post, or null if there's nothing it could ask for. `scale` asks for more
 * (an outpost's own board asks half again as many); the worlds named must hold the scaled count.
 */
export function specimenJob(state: GameState, world: World, rng: Rng, serial: number, scale = 1): Contract | null {
  const racks = shipSpecimenSlots(state);
  const options = specimenOpportunities(state, world).flatMap((base) => {
    const count = Math.max(1, Math.round(wanted(base, rng) * scale));
    const size = base.kind === "fauna" ? (CREATURES_BY_NAME.get(base.species)?.size ?? 1) : 1;
    if (count * size > racks) return [];
    // Only worlds that hold the whole count are named, and between them they hold plenty to spare.
    const holders = base.perBody.filter((b) => b.n >= count);
    const o = { ...base, available: holders.reduce((n, b) => n + b.n, 0), bodyIds: holders.slice(0, 3).map((b) => b.id), nearestLy: holders[0]?.ly ?? 0 };
    if (holders.length === 0 || o.available < count * (o.kind === "fauna" ? FAUNA_MARGIN : FLORA_MARGIN)) return [];
    if (o.kind === "fauna") {
      const entry = CREATURES_BY_NAME.get(o.species);
      if (!entry || speciesCaptureChance(state, entry) < SPECIMEN_JOB_MIN_CAPTURE) return [];
    }
    return [{ o, count }];
  });
  if (options.length === 0) return null;
  // Common species come up more often; animals now and then.
  const { o, count } = rng.weighted(options.map((x) => [x, (x.o.rarity === 1 ? 4 : x.o.rarity === 2 ? 2 : 1) * (x.o.kind === "fauna" ? 0.7 : 1)] as const));
  const entry = o.kind === "fauna" ? CREATURES_BY_NAME.get(o.species) : undefined;
  const priceMult = FLORA_BY_NAME.get(o.species)?.priceMult ?? entry?.priceMult ?? 1;
  const names = o.bodyIds.map((id) => world.body(id).body.name);
  const where = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  // Well above what the Lyceum pays over the counter, with the trip out and, for animals, the risk on top.
  const reward = Math.round((count * SPECIMEN_PRICE * priceMult * 1.8 + 300 * o.nearestLy + (o.kind === "fauna" ? 2_500 : 1_500)) / 50) * 50;
  const what = o.kind === "fauna" ? `${count} live ${o.species}${count === 1 ? "" : "s"}` : `${count} ${o.species} sample${count === 1 ? "" : "s"}`;
  return {
    id: `specimens-${serial}`,
    clan: "lyceum",
    kind: "specimens",
    title: `Lyceum: ${what}`,
    text:
      o.kind === "fauna"
        ? `The Lyceum's zoologists want ${what}, taken unhurt. Scouts have reported them on ${where}.`
        : `The Lyceum's botanists want ${what} for the seed vaults. It's known to grow on ${where}.`,
    species: o.species,
    bodyIds: o.bodyIds,
    count,
    reward,
    durationDays: rng.int(240, 360),
    deadline: null,
    status: "offered",
  };
}
