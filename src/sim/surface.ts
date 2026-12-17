/**
 * Planet surfaces. A world is split into many regions; each landing explores one region, shown
 * as a top-down tile map (one tile ≈ 2 km). Terrain and deposits regenerate from the seed;
 * what the player has discovered or dug out is stored separately in RegionKnowledge.
 */
import { badlandsChance, floraSitesRange, hiddenSeamChance, hostileLifeOf, oreCountMult, oreTonnageMult, universeOf } from "./settings";
import { CREATURES, type CreatureEntry } from "../data/creatures";
import { SEAS } from "../data/seas";
import { COMMODITIES, type CommodityId } from "../data/commodities";
import { climateOf, FLORA, type Climate } from "../data/catalog";
import { climateMemo, hasClimateBands, regionZoneShares, worldZones, Zone, zoneAt, zoneClimate } from "./climate";
import type { Body } from "./bodies";
import { generateGalaxy, INTREPID_POS, type Galaxy } from "./galaxy";
import { hashSeed, rngFor, type Rng } from "./rng";
import { disk, hexDistance, hexWorldPos, neighbors, ring } from "./hex";
import { clamp, dist, type Vec2 } from "./units";

export const REGION_SIZE = 48;
export const TILE_KM = 2;

export const Terrain = {
  plain: 0,
  rough: 1,
  mountain: 2,
  ice: 3,
  liquid: 4,
  lava: 5,
} as const;
export type Terrain = (typeof Terrain)[keyof typeof Terrain];

export const TERRAIN_INFO: Record<Terrain, { name: string; minutes: number; energy: number; passable: "yes" | "climb" | "no" }> = {
  [Terrain.plain]: { name: "Plain", minutes: 8, energy: 1, passable: "yes" },
  [Terrain.rough]: { name: "Rough ground", minutes: 20, energy: 2.5, passable: "yes" },
  [Terrain.mountain]: { name: "Mountains", minutes: 45, energy: 4, passable: "climb" },
  [Terrain.ice]: { name: "Ice", minutes: 12, energy: 1.5, passable: "yes" },
  [Terrain.liquid]: { name: "Liquid", minutes: 0, energy: 0, passable: "no" },
  [Terrain.lava]: { name: "Lava", minutes: 0, energy: 0, passable: "no" },
};

/** What a terrain is called on this world: its liquid is "Liquid methane" (or ammonia, sulfuric acid) where the seas aren't water (AW-189). */
export function terrainName(body: Pick<Body, "sea">, terrain: Terrain): string {
  if (terrain === Terrain.liquid && body.sea) {
    const liquid = SEAS[body.sea].liquid;
    return liquid.charAt(0).toUpperCase() + liquid.slice(1);
  }
  return TERRAIN_INFO[terrain].name;
}

export interface DepositSpec {
  id: number;
  /** Only crews with Hidden Seams (geology) can detect it. */
  hidden?: boolean;
  commodity: CommodityId;
  /** 0..1: fraction of extracted rock that is worth keeping. */
  grade: number;
  depthM: number;
  tonnes: number;
}

export interface Deposit extends DepositSpec {
  x: number;
  y: number;
}

export interface FloraSpec {
  id: number;
  /** Only crews with an Ecologist can spot it. */
  hidden?: boolean;
  species: string;
  /** On a world with latitude climate (AW-265), the zone it grows in: it's placed there. */
  zone?: Zone;
}

export interface FloraSite extends FloraSpec {
  x: number;
  y: number;
}

export interface RegionMap {
  bodyId: string;
  region: number;
  /** Planet-wide hex coordinates of this region's (0, 0) tile. */
  origin: Vec2;
  width: number;
  height: number;
  terrain: Uint8Array;
  elevation: Float32Array;
  deposits: Deposit[];
  /** Specimen sites, on living worlds only. */
  flora: FloraSite[];
  /** Where creatures start out (AW-215), on living worlds only; where they are now lives in the save. */
  creatures?: CreatureSpawn[];
  landing: Vec2;
  /** Each tile's climate zone (AW-265), on worlds with latitude climate only. */
  zones?: Uint8Array;
}

/** A creature's starting place in a region (region-local coordinates). */
export interface CreatureSpawn {
  id: number;
  /** CreatureEntry id. */
  species: string;
  x: number;
  y: number;
}

/** Creature ids start here, clear of deposits, flora and the sea sites. */
export const CREATURE_ID_BASE = 200;

/** What the player knows about a region. Lives in the save file. */
export interface RegionKnowledge {
  discovered: number[];
  prospected: number[];
  drillSites: number[];
  /** Tonnes already removed from each deposit. */
  extracted: Record<number, number>;
  visits: number;
  /** Flora sites spotted by the rover, and those already sampled. */
  floraFound: number[];
  floraSampled: number[];
  /** Deposits and plant sites sensed but not yet identified (shown as "?" until the sensors get close). */
  sensed?: number[];
  floraSensed?: number[];
  /** Tiles swept by rover sensors, as a bitset of 32-bit words (row-major). The "painted" map. */
  explored: number[];
}

export function regionKey(bodyId: string, region: number): string {
  return `${bodyId}#${region}`;
}

export function emptyKnowledge(): RegionKnowledge {
  return {
    discovered: [],
    prospected: [],
    drillSites: [],
    extracted: {},
    visits: 0,
    floraFound: [],
    floraSampled: [],
    explored: [],
  };
}

/** Fill in fields added since a save was written. */
export function normalizeKnowledge(k: RegionKnowledge): RegionKnowledge {
  k.floraFound ??= [];
  k.floraSampled ??= [];
  k.explored ??= [];
  return k;
}

const TILES = REGION_SIZE * REGION_SIZE;

export function isExplored(k: RegionKnowledge, x: number, y: number): boolean {
  const i = y * REGION_SIZE + x;
  return (((k.explored[i >> 5] ?? 0) >>> (i & 31)) & 1) === 1;
}

/** Mark every tile within `radius` hex steps of (cx, cy) as swept. Returns how many were new. */
export function markExplored(k: RegionKnowledge, cx: number, cy: number, radius: number): number {
  let fresh = 0;
  for (const { x, y } of disk({ x: cx, y: cy }, radius)) {
    if (x < 0 || y < 0 || x >= REGION_SIZE || y >= REGION_SIZE) continue;
    {
      const i = y * REGION_SIZE + x;
      const word = k.explored[i >> 5] ?? 0;
      const bit = 1 << (i & 31);
      if ((word & bit) === 0) {
        k.explored[i >> 5] = (word | bit) | 0;
        fresh++;
      }
    }
  }
  return fresh;
}

/** Fraction of the region's tiles the rover has swept, 0..1. */
export function exploredFraction(k: RegionKnowledge | undefined): number {
  if (!k?.explored?.length) return 0;
  let count = 0;
  for (const word of k.explored) {
    let w = word >>> 0;
    while (w) {
      w &= w - 1;
      count++;
    }
  }
  return count / TILES;
}

/** The handful of cataloged plant species that grow on a living world, in every climate it has; stable per body. */
export function bodySpecies(seed: number, body: Body): string[] {
  const out = new Set<string>();
  for (const z of worldZones(seed, body)) for (const s of climateSpecies(seed, body, zoneClimate(body, z))) out.add(s);
  return [...out];
}

/**
 * The plants of one climate on a living world. The world's own climate keeps its long-standing list (and stream);
 * the caps and the desert belt of a world with latitude climate (AW-265) draw theirs from their own streams.
 */
export function climateSpecies(seed: number, body: Body, climate: Climate): string[] {
  // Life on a world with exotic seas lives in the sea (AW-189).
  if (!body.life || body.sea) return [];
  return speciesMemo(seed, body, climate, () => pickClimateSpecies(seed, body, climate));
}
const speciesMemo = climateMemo<string[]>();
const creatureMemo = climateMemo<{ land: string[]; sea: string[] }>();

function pickClimateSpecies(seed: number, body: Body, climate: Climate): string[] {
  const rng = rngFor(seed, body.id, climate === climateOf(body.tempC) ? "species" : `species-${climate}`);
  // Land plants only: sea life has its own list (aquaticSpecies), so adding it never reshuffles these.
  const pool = FLORA.filter((f) => !f.aquatic && f.climates.includes(climate));
  const names = new Set<string>();
  const want = Math.min(pool.length, rng.int(3, 6));
  for (let guard = 0; names.size < want && guard < 200; guard++) {
    names.add(rng.weighted(pool.map((f) => [f.name, f.rarity === 1 ? 6 : f.rarity === 2 ? 3 : 1] as const)));
  }
  // The galaxy's song moss world (generation 9, AW-338): in its own climate, added last so its other plants stay as they were.
  if (body.songMoss && climate === climateOf(body.tempC)) names.add("song moss");
  return [...names];
}

/** Sea life on a living world with open water (AW-17), from its own stream. */
export function aquaticSpecies(seed: number, body: Body): string[] {
  if (!body.life) return [];
  const sea = body.sea;
  if (!sea && ((body.kind !== "terrestrial" && body.kind !== "ocean") || body.tempC < -10)) return [];
  const climate = climateOf(body.tempC);
  // Water life lives in water; methane life only in methane (AW-189).
  const pool = FLORA.filter((f) => f.aquatic && (sea ? f.seas?.includes(sea) : !f.seas && f.climates.includes(climate)));
  if (pool.length === 0) return [];
  const rng = rngFor(seed, body.id, "sea-species");
  const names = new Set<string>();
  const want = Math.min(pool.length, rng.int(2, 3));
  for (let guard = 0; names.size < want && guard < 100; guard++) {
    names.add(rng.weighted(pool.map((f) => [f.name, f.rarity === 1 ? 6 : f.rarity === 2 ? 3 : 1] as const)));
  }
  return [...names];
}

/** Seabed deposits and sea-life sites get ids from here up, clear of the land sites and hidden layers. */
export const SEA_ID_BASE = 100;

/**
 * Seabed deposits and sea life in a region with open water (AW-17). Their own random streams, so
 * no land site ever moves. The first scouts had no way onto the water: nothing at sea has been worked.
 */
function seaSites(seed: number, body: Body, region: number, terrain: Uint8Array, w: number, h: number): { deposits: Deposit[]; flora: FloraSite[] } {
  const water: number[] = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (terrain[y * w + x] === Terrain.liquid) water.push(y * w + x);
  if (water.length < w * h * 0.05) return { deposits: [], flora: [] };
  const rng = rngFor(seed, body.id, region, "sea");
  const at = (): Vec2 => {
    const i = water[rng.int(0, water.length - 1)] as number;
    return { x: i % w, y: Math.floor(i / w) };
  };
  // Exotic seas hold what they're made of, and what's dissolved in them (AW-189).
  const exotic = body.sea ? SEAS[body.sea].dredge : null;
  const entries = exotic ?? (Object.entries(body.resources) as [CommodityId, number][]);
  const nDeposits = entries.length === 0 ? 0 : body.kind === "ocean" ? rng.int(2, 4) : exotic ? rng.int(2, 3) : rng.int(0, 2);
  const scale = frontierTonnage(seed, body);
  const deposits: Deposit[] = Array.from({ length: nDeposits }, (_, i) => {
    const spec = depositSpec(rng, body, entries, exotic ? 2.5 : rng.range(0.5, 1.3), SEA_ID_BASE + i);
    return { ...spec, tonnes: Math.max(5, Math.round(spec.tonnes * scale)), ...at() };
  });
  const species = aquaticSpecies(seed, body);
  const flora: FloraSite[] =
    species.length === 0 ? [] : Array.from({ length: rng.int(1, 3) }, (_, i) => ({ id: SEA_ID_BASE + i, species: rng.pick(species), ...at() }));
  return { deposits, flora };
}

/** Specimen sites in one region of a living world. */
export function regionFlora(seed: number, body: Body, region: number): FloraSpec[] {
  const species = bodySpecies(seed, body);
  if (species.length === 0) return [];
  const rng = rngFor(seed, body.id, region, "flora");
  const [lo, hi] = floraSitesRange(seed);
  if (!hasClimateBands(body)) return Array.from({ length: rng.int(lo, hi) }, (_, id) => ({ id, species: rng.pick(species) }));
  const pickZone = zonePicker(seed, body, region, (z) => climateSpecies(seed, body, zoneClimate(body, z)).length > 0);
  return Array.from({ length: rng.int(lo, hi) }, (_, id) => {
    const zone = pickZone(rng);
    return { id, species: rng.pick(climateSpecies(seed, body, zoneClimate(body, zone))), zone };
  });
}

/**
 * Picks a zone for a site in a region of a world with latitude climate (AW-265), weighted by how much of the
 * region lies in it, among the zones `has` allows (the temperate band, if none of the region's zones qualifies).
 */
function zonePicker(seed: number, body: Body, region: number, has: (z: Zone) => boolean): (rng: Rng) => Zone {
  const shares = regionZoneShares(seed, body, region);
  const options = ([Zone.temperate, Zone.arid, Zone.polar] as const).filter((z) => shares[z] > 0 && has(z)).map((z) => [z, shares[z]] as const);
  if (options.length === 0) return () => Zone.temperate;
  return (rng) => rng.weighted(options);
}

/**
 * Life signs from orbit: how many plant sites a region holds (the ordinary ones; the hidden layer
 * needs an Ecologist on the ground). Cheap enough to compute for every region.
 */
export function regionLifeSignal(seed: number, body: Body, region: number): number {
  return regionFlora(seed, body, region).length;
}

/** The rarest plants in a region (rarity 3), by name: what a field xenolab picks out from orbit (AW-201). */
export function regionRareSpecies(seed: number, body: Body, region: number): string[] {
  const rare = new Set(FLORA.filter((f) => f.rarity === 3).map((f) => f.name));
  return [...new Set(regionFlora(seed, body, region).map((f) => f.species).filter((s) => rare.has(s)))];
}

// --- creatures (AW-215) --------------------------------------------------------------------------

/**
 * A Badlands world: an uncharted living world ruled by apex predators. The first scouts never charted one (the
 * ones who found them didn't come back to report). None at all with Hostile life set to None.
 */
export function isBadlands(seed: number, body: Body): boolean {
  if (!body.life || body.sea || body.easy || body.nickname || body.surface === "none") return false;
  if (frontierOf(seed, body).frontier !== "uncharted") return false;
  return rngFor(seed, body.id, "badlands").next() < badlandsChance(seed);
}

/** Can hostile or territorial creatures live here? Never with Hostile life off, in the home systems, or on named worlds like the Meadow. */
export function hostilesAllowed(seed: number, body: Body): boolean {
  return hostileLifeOf(seed) !== "none" && !body.easy && !body.nickname && frontierOf(seed, body).frontier !== "home";
}

const fierce = (c: CreatureEntry) => c.temperament === "hostile" || c.temperament === "territorial";

/** Every land animal of a living world, in all the climates it has (AW-265). */
export function allLandCreatures(seed: number, body: Body): string[] {
  const out = new Set<string>();
  for (const z of worldZones(seed, body)) for (const id of bodyCreatureSpecies(seed, body, zoneClimate(body, z)).land) out.add(id);
  return [...out];
}

/**
 * The creature species of a living world (ids), land and sea, stable per body. `landClimate` picks the land animals
 * of one of its climate zones (AW-265); the world's own climate keeps its long-standing list. Sea life is the world's own.
 */
export function bodyCreatureSpecies(seed: number, body: Body, landClimate?: Climate): { land: string[]; sea: string[] } {
  if (!body.life) return { land: [], sea: [] };
  return creatureMemo(seed, body, landClimate ?? "", () => pickCreatureSpecies(seed, body, landClimate));
}

function pickCreatureSpecies(seed: number, body: Body, landClimate?: Climate): { land: string[]; sea: string[] } {
  const climate = climateOf(body.tempC);
  const zoneTag = landClimate && landClimate !== climate ? `-${landClimate}` : "";
  const badlands = isBadlands(seed, body);
  const hostile = hostilesAllowed(seed, body);
  const many = hostileLifeOf(seed) === "plentiful";
  const weight = (c: CreatureEntry): number => {
    let w = c.rarity === 1 ? 6 : c.rarity === 2 ? 3 : 1;
    if (fierce(c)) w *= badlands ? 4 : many ? 2 : 1;
    if (c.badlands) w *= 6;
    return w;
  };
  const choose = (pool: CreatureEntry[], tag: string, lo: number, hi: number): string[] => {
    if (pool.length === 0) return [];
    const rng = rngFor(seed, body.id, tag);
    const want = Math.min(pool.length, rng.int(lo, hi));
    const picked = new Set<string>();
    for (let guard = 0; picked.size < want && guard < 200; guard++) picked.add(rng.weighted(pool.map((c) => [c.id, weight(c)] as const)));
    return [...picked];
  };
  const allowed = (c: CreatureEntry) => (hostile || !fierce(c)) && (badlands || !c.badlands);
  // Land animals don't live on worlds whose life is all in an exotic sea (AW-189), as with plants.
  const land = body.sea ? [] : CREATURES.filter((c) => !c.aquatic && c.climates.includes(landClimate ?? climate) && allowed(c));
  const wet = !body.sea && (body.kind === "terrestrial" || body.kind === "ocean") && body.tempC >= -10;
  const sea = wet ? CREATURES.filter((c) => c.aquatic && c.climates.includes(climate) && allowed(c)) : [];
  return { land: choose(land, `creature-species${zoneTag}`, badlands ? 4 : 3, badlands ? 6 : 5), sea: choose(sea, "sea-creature-species", 1, 2) };
}

/** Creatures in one region, placed with their own streams so no deposit or plant moves. */
function regionCreatures(
  seed: number,
  body: Body,
  region: number,
  terrain: Uint8Array,
  w: number,
  h: number,
  landing: Vec2,
  zones: Uint8Array | null,
): CreatureSpawn[] {
  const species = bodyCreatureSpecies(seed, body);
  const banded = hasClimateBands(body);
  const landOf = (z: Zone) => bodyCreatureSpecies(seed, body, zoneClimate(body, z)).land;
  const anyLand = banded ? ([Zone.temperate, Zone.arid, Zone.polar] as const).some((z) => landOf(z).length > 0) : species.land.length > 0;
  if (!anyLand && species.sea.length === 0) return [];
  const rng = rngFor(seed, body.id, region, "creatures");
  const badlands = isBadlands(seed, body);
  const life = universeOf(seed).life;
  const [lo, hi] = life === "scarce" ? [1, 3] : life === "plentiful" ? [3, 6] : [2, 4];
  const out: CreatureSpawn[] = [];
  const place = (id: string, water: boolean, zone?: Zone): void => {
    const entry = CREATURES.find((c) => c.id === id);
    const keepOff = entry && fierce(entry) ? 7 : 4;
    for (let tries = 0; tries < 120; tries++) {
      const x = rng.int(1, w - 2);
      const y = rng.int(1, h - 2);
      const t = terrain[y * w + x] as Terrain;
      if (water ? t !== Terrain.liquid : TERRAIN_INFO[t].passable === "no") continue;
      // Latitude climate (AW-265): a desert or polar animal keeps to its own zone.
      if (zone !== undefined && zones && tries < 90 && zones[y * w + x] !== zone) continue;
      if (hexDistance({ x, y }, landing) < keepOff) continue;
      out.push({ id: CREATURE_ID_BASE + out.length, species: id, x, y });
      return;
    }
  };
  if (anyLand && !banded) {
    const n = rng.int(lo, hi) + (badlands ? 3 : 0);
    for (let i = 0; i < n; i++) place(rng.pick(species.land), false);
  } else if (anyLand) {
    // Each animal lives in a zone, weighted by how much of the region lies in it, and keeps to it.
    const pickZone = zonePicker(seed, body, region, (z) => landOf(z).length > 0);
    const n = rng.int(lo, hi) + (badlands ? 3 : 0);
    for (let i = 0; i < n; i++) {
      const zone = pickZone(rng);
      const pool = landOf(zone);
      if (pool.length > 0) place(rng.pick(pool), false, zone);
    }
  }
  if (species.sea.length > 0) {
    let water = 0;
    for (let i = 0; i < terrain.length; i++) if (terrain[i] === Terrain.liquid) water++;
    if (water >= w * h * 0.05) {
      const n = rng.int(1, 2);
      for (let i = 0; i < n; i++) place(rng.pick(species.sea), true);
    }
  }
  return out;
}

const galaxyCache = new Map<number, Galaxy>();
function galaxyFor(seed: number): Galaxy {
  let g = galaxyCache.get(seed);
  if (!g) {
    g = generateGalaxy(seed);
    galaxyCache.clear();
    galaxyCache.set(seed, g);
  }
  return g;
}

export type Frontier = "home" | "charted" | "uncharted";

/** How picked-over a body's system is: the first scouts worked the home and charted stars. */
export function frontierOf(seed: number, body: Body): { frontier: Frontier; ly: number } {
  const sysId = body.id.split(".")[0] as string;
  const sys = galaxyFor(seed).systems.find((s) => s.id === sysId);
  if (!sys) return { frontier: "uncharted", ly: 0 };
  const ly = dist(sys.pos, INTREPID_POS);
  return { frontier: sys.home ? "home" : sys.charted ? "charted" : "uncharted", ly };
}

/**
 * Seams left in the ground. Home and charted worlds were skimmed by the first scouts; past the
 * charted stars the seams are richer, and grow richer the farther out you go (1.25x to 1.8x).
 */
export function frontierTonnage(seed: number, body: Body): number {
  const { frontier, ly } = frontierOf(seed, body);
  if (frontier === "home") return 0.9;
  if (frontier === "charted") return 1;
  return Math.min(1.8, 1.25 + 0.05 * Math.max(0, ly - 6));
}

/** Share of a world's deposits the scouts already worked out (they're simply gone). */
export function scoutedShare(seed: number, body: Body): number {
  // Generation 7 sets it on the body (AW-227); earlier worlds keep the old shares.
  if (body.scouted !== undefined) return body.scouted;
  const { frontier } = frontierOf(seed, body);
  return frontier === "home" ? 0.2 : frontier === "charted" ? 0.1 : 0;
}

/** Was this deposit worked out by the first scouts? Deterministic per deposit; decided after placement. */
export function scoutedOut(seed: number, body: Body, region: number, id: number): boolean {
  const share = scoutedShare(seed, body);
  return share > 0 && (hashSeed(seed, body.id, region, id, "scouted") % 1000) / 1000 < share;
}

/**
 * Every deposit the generator rolls for a region, scouted-out ones included, with tonnage scaled for
 * the frontier. Placement walks this full list so positions (and plant sites after them) never shift.
 */
export function rawRegionDeposits(seed: number, body: Body, region: number): DepositSpec[] {
  const scale = frontierTonnage(seed, body);
  return rolledDeposits(seed, body, region).map((d) => ({ ...d, tonnes: Math.max(5, Math.round(d.tonnes * scale)) }));
}

/** Deposit list without positions (what's actually left); cheap enough for every region in an orbital scan. */
export function regionDeposits(seed: number, body: Body, region: number): DepositSpec[] {
  return rawRegionDeposits(seed, body, region).filter((d) => !scoutedOut(seed, body, region, d.id));
}

function rolledDeposits(seed: number, body: Body, region: number): DepositSpec[] {
  const rng = rngFor(seed, body.id, region, "deposits");
  const entries = Object.entries(body.resources) as [CommodityId, number][];
  if (entries.length === 0) return [];
  // Home worlds: reliable but modest, since the first scouts skimmed the best seams.
  const richness = body.easy ? rng.range(0.45, 0.9) : rng.range(0.3, 1.6);
  const count = Math.round(rng.range(3, 9) * richness * (body.kind === "asteroid" ? 0.6 : 1) * oreCountMult(seed));
  const deposits: DepositSpec[] = [];
  const size = oreTonnageMult(seed);
  for (let i = 0; i < count; i++) {
    const d = depositSpec(rng, body, entries, richness, i);
    deposits.push(size === 1 ? d : { ...d, tonnes: Math.round(d.tonnes * size) });
  }
  return deposits;
}

function depositSpec(rng: Rng, body: Body, entries: [CommodityId, number][], richness: number, id: number): DepositSpec {
  const commodity = rng.weighted(entries);
  const abundance = body.resources[commodity] ?? 0.2;
  const grade = clamp(abundance * rng.range(0.25, 0.9) * richness, 0.05, 1);
  // Precious ores come in smaller seams; shallow seams are more common than deep ones.
  const sizeScale = clamp(Math.sqrt(150 / COMMODITIES[commodity].basePrice), 0.25, 1.6);
  return {
    id,
    commodity,
    grade: Math.round(grade * 100) / 100,
    // Home worlds: the first scouts drilled the shallow seams' cores; most are within a starter drill's reach.
    depthM: Math.round(15 + (body.easy ? 385 : 885) * Math.pow(rng.next(), 1.7)),
    tonnes: Math.round(rng.range(30, 260) * (0.5 + grade) * sizeScale),
  };
}

/**
 * The hidden layer (Hidden Seams): about one extra deposit per two regions, from its own random
 * stream so the ordinary deposits never change. Ids continue after the ordinary ones.
 */
export function hiddenDeposits(seed: number, body: Body, region: number, firstId: number): DepositSpec[] {
  const entries = Object.entries(body.resources) as [CommodityId, number][];
  if (entries.length === 0) return [];
  const rng = rngFor(seed, body.id, region, "hidden-deposits");
  const count = rng.chance(hiddenSeamChance(seed)) ? 1 : 0;
  // The seams other crews miss are the good ones: the world's pricier minerals, at a high grade.
  const valued = entries.map(([id, a]) => [id, a * COMMODITIES[id].basePrice] as [CommodityId, number]);
  return Array.from({ length: count }, (_, i) => {
    const spec = depositSpec(rng, body, valued, rng.range(1.1, 1.6), firstId + i);
    return { ...spec, tonnes: Math.round(spec.tonnes * 1.5), hidden: true };
  });
}

/** The hidden layer of plant sites (Ecologist): one or two per region on living worlds. */
export function hiddenFlora(seed: number, body: Body, region: number, firstId: number): FloraSpec[] {
  const species = bodySpecies(seed, body);
  if (species.length === 0) return [];
  const rng = rngFor(seed, body.id, region, "hidden-flora");
  if (!hasClimateBands(body)) return Array.from({ length: rng.int(1, 2) }, (_, i) => ({ id: firstId + i, species: rng.pick(species), hidden: true }));
  const pickZone = zonePicker(seed, body, region, (z) => climateSpecies(seed, body, zoneClimate(body, z)).length > 0);
  return Array.from({ length: rng.int(1, 2) }, (_, i) => {
    const zone = pickZone(rng);
    return { id: firstId + i, species: rng.pick(climateSpecies(seed, body, zoneClimate(body, zone))), hidden: true, zone };
  });
}

/**
 * Estimated value of a region's deposits, blurred by sensor quality (tier 3+ is exact).
 * Tier 1 sees surface signatures only, so it counts every seam. Tier 2+ penetrates the crust:
 * given `reachM` (the drill's reach) it counts only value the ship can actually dig out.
 */
export function regionSignal(
  seed: number,
  body: Body,
  region: number,
  sensorTier: number,
  reachM = Infinity,
  /** Tonnes already taken from each deposit (RegionKnowledge.extracted): what's gone doesn't read (AW-228). */
  extracted?: Record<number, number>,
): number {
  const depthAware = sensorTier >= 2;
  const truth = regionDeposits(seed, body, region)
    .filter((d) => !depthAware || d.depthM <= reachM)
    .reduce((sum, d) => sum + Math.max(0, d.tonnes - (extracted?.[d.id] ?? 0)) * d.grade * COMMODITIES[d.commodity].basePrice, 0);
  const blur = sensorTier >= 3 ? 0 : sensorTier === 2 ? 0.2 : 0.5;
  const noise = rngFor(seed, body.id, region, "signal", sensorTier).range(-blur, blur);
  return Math.max(0, truth * (1 + noise));
}

/**
 * How a world's regions tile its surface: a grid of `cols` × `rows` regions, numbered row by
 * row from the north-west. Region n sits at column n % cols, row floor(n / cols); the last row
 * may be partly empty. Planet-wide hex coordinates run 0..width-1 by 0..height-1.
 */
export interface SurfaceLayout {
  cols: number;
  rows: number;
  regions: number;
  width: number;
  height: number;
}

export function surfaceLayout(body: Body): SurfaceLayout {
  const regions = Math.max(1, body.regions);
  const rows = Math.max(1, Math.round(Math.sqrt(regions / 2)));
  const cols = Math.ceil(regions / rows);
  return { cols, rows, regions, width: cols * REGION_SIZE, height: rows * REGION_SIZE };
}

export function regionOrigin(layout: SurfaceLayout, region: number): Vec2 {
  return { x: (region % layout.cols) * REGION_SIZE, y: Math.floor(region / layout.cols) * REGION_SIZE };
}

/** The region containing planet-wide tile (gx, gy), or null off the surface. */
export function regionAt(layout: SurfaceLayout, gx: number, gy: number): number | null {
  if (gx < 0 || gy < 0 || gx >= layout.width || gy >= layout.height) return null;
  const region = Math.floor(gy / REGION_SIZE) * layout.cols + Math.floor(gx / REGION_SIZE);
  return region < layout.regions ? region : null;
}

/**
 * Terrain is one continuous field across the whole planet, so neighboring regions meet
 * seamlessly. (Regions are 48 rows tall, an even number, so hex row parity is preserved.)
 */
export function generateRegion(seed: number, body: Body, region: number): RegionMap {
  const w = REGION_SIZE;
  const h = REGION_SIZE;
  const origin = regionOrigin(surfaceLayout(body), region);
  const noiseSeed = hashSeed(seed, body.id, "terrain");
  const seaSeed = hashSeed(seed, body.id, "sea");
  const ruggedness = 0.15 * body.tectonics + (body.kind === "asteroid" ? 0.3 : 0);
  // Continental worlds (AW-210): a planet-scale field shapes continents and ocean basins.
  const cont = continentParams(seed, body);

  const elevation = new Float32Array(w * h);
  const terrain = new Uint8Array(w * h);
  // Latitude climate (AW-265): each tile's zone, and ice caps toward the poles.
  const zones = hasClimateBands(body) ? new Uint8Array(w * h) : null;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Sample at each hex's true center in planet-wide space: no row skew, no seams.
      const p = hexWorldPos(origin.x + x, origin.y + y);
      const e = fbm(noiseSeed, p.x / 14, p.y / 14, 4);
      const rough = fbm(noiseSeed ^ 0x9e3779b9, p.x / 5, p.y / 5, 2);
      // Sea level drifts slowly across the planet: wetter basins, drier highlands.
      const seaLevel = (fbm(seaSeed, p.x / 140, p.y / 140, 2) - 0.5) * 0.3;
      const i = y * w + x;
      if (cont) {
        // Shifted so the sea line sits where a terrestrial world's usually does: the map's shading reads it there.
        const es = contHeight(cont, e, p);
        elevation[i] = es;
        terrain[i] = classifyContinental(body, e, es, rough, seaLevel * 0.3, ruggedness);
      } else {
        elevation[i] = e;
        terrain[i] = classify(body, e, rough, seaLevel, ruggedness);
      }
      if (zones) {
        const zone = zoneAt(seed, body, origin.x + x, origin.y + y);
        zones[i] = zone;
        // The caps: the sea freezes to pack ice and the lowlands lie under ice; the ranges stand up out of it.
        if (zone === Zone.polar && terrain[i] !== Terrain.mountain) terrain[i] = Terrain.ice;
      }
    }
  }

  const landing = findLanding(terrain, w, h);
  const placeRng = rngFor(seed, body.id, region, "placement");
  // On continental worlds, sites prefer ground the rover can drive to from the landing (not across a strait).
  const reach = cont ? reachableFrom(terrain, w, h, landing) : null;
  const rolled = rawRegionDeposits(seed, body, region);
  const placed: Deposit[] = rolled.map((spec) => {
    for (let tries = 0; tries < 200; tries++) {
      const x = placeRng.int(1, w - 2);
      const y = placeRng.int(1, h - 2);
      const t = terrain[y * w + x] as Terrain;
      if (reach && tries < 150 && !reach[y * w + x]) continue;
      // On ocean worlds most seams lie under the sea, for the amphibious rover to dredge. (Continental worlds keep theirs ashore.)
      if (TERRAIN_INFO[t].passable === "no" && !(body.kind === "ocean" && t === Terrain.liquid)) continue;
      if (hexDistance({ x, y }, landing) < 4) continue;
      return { ...spec, x, y };
    }
    return { ...spec, x: landing.x + 3, y: landing.y };
  });

  // The scouts' worked-out seams are gone; the rest keep their places (and their ids).
  const deposits: Deposit[] = placed.filter((d) => !scoutedOut(seed, body, region, d.id));

  const flora: FloraSite[] = regionFlora(seed, body, region).map((spec) => {
    for (let tries = 0; tries < 200; tries++) {
      const x = placeRng.int(1, w - 2);
      const y = placeRng.int(1, h - 2);
      const t = terrain[y * w + x] as Terrain;
      if (reach && tries < 150 && !reach[y * w + x]) continue;
      if (TERRAIN_INFO[t].passable !== "yes") continue;
      // Latitude climate (AW-265): a desert or polar plant grows in its own zone.
      if (spec.zone !== undefined && zones && tries < 150 && zones[y * w + x] !== spec.zone) continue;
      if (hexDistance({ x, y }, landing) < 3) continue;
      return { ...spec, x, y };
    }
    return { ...spec, x: landing.x, y: landing.y + 2 };
  });

  // The hidden layers, placed with their own stream so the ordinary sites above never move.
  const hiddenRng = rngFor(seed, body.id, region, "hidden-placement");
  const spot = (minFromLanding: number, needYes: boolean, zone?: Zone): Vec2 => {
    for (let tries = 0; tries < 200; tries++) {
      const x = hiddenRng.int(1, w - 2);
      const y = hiddenRng.int(1, h - 2);
      const passable = TERRAIN_INFO[terrain[y * w + x] as Terrain].passable;
      if (passable === "no" || (needYes && passable !== "yes")) continue;
      if (zone !== undefined && zones && tries < 150 && zones[y * w + x] !== zone) continue;
      if (hexDistance({ x, y }, landing) < minFromLanding) continue;
      return { x, y };
    }
    return { x: landing.x + 2, y: landing.y + 2 };
  };
  for (const spec of hiddenDeposits(seed, body, region, rolled.length)) deposits.push({ ...spec, ...spot(4, false) });
  for (const spec of hiddenFlora(seed, body, region, flora.length)) flora.push({ ...spec, ...spot(3, true, spec.zone) });

  const sea = seaSites(seed, body, region, terrain, w, h);
  deposits.push(...sea.deposits);
  flora.push(...sea.flora);

  // One site of a kind per hex (AW-298): a deposit or plant that landed on one already taken moves to the nearest free
  // hex of its own sort (dry ground, or water for seabed sites). Nothing else moves.
  separateSites(deposits, terrain, w, h);
  separateSites(flora, terrain, w, h);
  const creatures = regionCreatures(seed, body, region, terrain, w, h, landing, zones);
  return { bodyId: body.id, region, origin, width: w, height: h, terrain, elevation, deposits, flora, creatures, landing, ...(zones ? { zones } : {}) };
}

/** Move any site sharing a hex with an earlier one to the nearest free hex like the one it was on (AW-298). */
function separateSites(sites: { x: number; y: number }[], terrain: Uint8Array, w: number, h: number): void {
  const taken = new Set<number>();
  for (const site of sites) {
    if (taken.has(site.y * w + site.x)) {
      const wet = terrain[site.y * w + site.x] === Terrain.liquid;
      search: for (let r = 1; r <= 6; r++) {
        for (const p of ring(site, r)) {
          if (p.x < 1 || p.y < 1 || p.x >= w - 1 || p.y >= h - 1 || taken.has(p.y * w + p.x)) continue;
          const t = terrain[p.y * w + p.x] as Terrain;
          if (wet ? t !== Terrain.liquid : TERRAIN_INFO[t].passable === "no") continue;
          site.x = p.x;
          site.y = p.y;
          break search;
        }
      }
    }
    taken.add(site.y * w + site.x);
  }
}

/** Elevation below which a world with exotic seas is sea: lowland seas and lakes, like a terrestrial world's. */
export const EXOTIC_SEA_LEVEL = 0.34;

/** Elevation below which an ocean world is sea: about three-quarters water, in island chains (terrestrial worlds use 0.32). */
export const OCEAN_SEA_LEVEL = 0.6;

function classify(body: Body, e: number, rough: number, seaLevel: number, ruggedness: number): Terrain {
  const mountainLine = 0.78 - ruggedness * 0.15;
  const roughLine = 0.62 - ruggedness * 0.1;
  const frozen = body.tempC < -10;

  if (body.kind === "volcanic" && e < 0.22 + seaLevel * 0.5) return Terrain.lava;
  // Exotic seas (AW-189): the lowlands hold liquid ammonia, methane or acid, never frozen.
  if (body.sea && e < EXOTIC_SEA_LEVEL + seaLevel) return Terrain.liquid;
  // Ocean worlds are open sea with island chains; terrestrial worlds have lakes and inland seas.
  if ((body.kind === "terrestrial" || body.kind === "ocean") && e < (body.kind === "ocean" ? OCEAN_SEA_LEVEL : 0.32) + seaLevel) {
    return frozen ? Terrain.ice : Terrain.liquid;
  }
  if (e > mountainLine) return Terrain.mountain;
  if (body.kind === "ice") return e > roughLine || rough > 0.72 ? Terrain.rough : Terrain.ice;
  if (e > roughLine || rough > 0.7 - ruggedness * 0.2) return Terrain.rough;
  return Terrain.plain;
}

/** Elevation below which a terrestrial world is sea (before the slow drift across the planet). */
export const TERRESTRIAL_SEA_LEVEL = 0.32;
/** How much of a continental world's height is local relief; the rest is the continent field. */
const CONT_LOCAL = 0.4;

let contTable: Float32Array | null = null;
/**
 * The height below which this share of a continental world lies, read off a table sampled once from
 * the same noise mix (every seed's noise has the same spread, so one table serves all).
 */
export function continentalQuantile(share: number): number {
  if (!contTable) {
    const rng = rngFor(1, "continent-table");
    const n = 4096;
    const t = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = rng.range(0, 200_000);
      const y = rng.range(0, 200_000);
      t[i] = CONT_LOCAL * fbm(17, x / 14, y / 14, 4) + (1 - CONT_LOCAL) * fbm(91, x / 100, y / 100, 3);
    }
    contTable = t.sort();
  }
  const i = Math.max(0, Math.min(contTable.length - 1, Math.floor(share * contTable.length)));
  return contTable[i] as number;
}

interface ContinentParams {
  seed: number;
  scale: number;
  shift: number;
}

/** A continental world's field settings, or null for every other world. */
function continentParams(seed: number, body: Body): ContinentParams | null {
  if (body.waterShare === undefined) return null;
  return {
    seed: hashSeed(seed, body.id, "continents"),
    scale: Math.max(50, Math.min(140, surfaceLayout(body).width / 5)),
    shift: TERRESTRIAL_SEA_LEVEL - continentalQuantile(body.waterShare),
  };
}

function contHeight(c: ContinentParams, local: number, p: Vec2): number {
  return CONT_LOCAL * local + (1 - CONT_LOCAL) * fbm(c.seed, p.x / c.scale, p.y / c.scale, 3) + c.shift;
}

/**
 * How high a continental world stands at planet tile (gx, gy), relative to its sea: positive is land,
 * negative sea. Null for other worlds. Cheap enough to sample for a map or a region check (AW-210).
 */
export function continentalLevel(seed: number, body: Body, gx: number, gy: number): number | null {
  const c = continentParams(seed, body);
  if (!c) return null;
  const p = hexWorldPos(Math.round(gx), Math.round(gy));
  const e = fbm(hashSeed(seed, body.id, "terrain"), p.x / 14, p.y / 14, 4);
  const drift = (fbm(hashSeed(seed, body.id, "sea"), p.x / 140, p.y / 140, 2) - 0.5) * 0.3 * 0.3;
  return contHeight(c, e, p) - (TERRESTRIAL_SEA_LEVEL + drift);
}

/** Share of a region that's dry land, sampled on an 8×8 grid: 1 for worlds without continents. */
export function regionLandShare(seed: number, body: Body, region: number): number {
  if (body.waterShare === undefined) return 1;
  const o = regionOrigin(surfaceLayout(body), region);
  let land = 0;
  for (let j = 0; j < 8; j++) {
    for (let i = 0; i < 8; i++) {
      const level = continentalLevel(seed, body, o.x + 3 + i * 6, o.y + 3 + j * 6) as number;
      if (level >= 0) land++;
    }
  }
  return land / 64;
}

/** Tiles a rover could reach from `start` without crossing impassable ground. */
function reachableFrom(terrain: Uint8Array, w: number, h: number, start: Vec2): Uint8Array {
  const seen = new Uint8Array(w * h);
  const queue: Vec2[] = [start];
  seen[start.y * w + start.x] = 1;
  while (queue.length > 0) {
    const cur = queue.pop() as Vec2;
    for (const n of neighbors(cur.x, cur.y)) {
      if (n.x < 0 || n.y < 0 || n.x >= w || n.y >= h) continue;
      const i = n.y * w + n.x;
      if (seen[i] || TERRAIN_INFO[terrain[i] as Terrain].passable === "no") continue;
      seen[i] = 1;
      queue.push(n);
    }
  }
  return seen;
}

/** Terrain on a continental world: sea by the continent-shaped height, land kinds by local relief. */
function classifyContinental(body: Body, e: number, es: number, rough: number, drift: number, ruggedness: number): Terrain {
  if (es < TERRESTRIAL_SEA_LEVEL + drift) return body.tempC < -10 ? Terrain.ice : Terrain.liquid;
  const coast = es < TERRESTRIAL_SEA_LEVEL + 0.04;
  if (!coast && e > 0.78 - ruggedness * 0.15) return Terrain.mountain;
  if (e > 0.62 - ruggedness * 0.1 || rough > 0.7 - ruggedness * 0.2) return Terrain.rough;
  return Terrain.plain;
}

function findLanding(terrain: Uint8Array, w: number, h: number): Vec2 {
  const center = { x: Math.floor(w / 2), y: Math.floor(h / 2) };
  for (let r = 0; r < Math.max(w, h); r++) {
    for (const { x, y } of ring(center, r)) {
      if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
      const t = terrain[y * w + x];
      if (t === Terrain.plain || t === Terrain.ice) return { x, y };
    }
  }
  return center;
}

export function terrainAt(map: RegionMap, x: number, y: number): Terrain | null {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null;
  return map.terrain[y * map.width + x] as Terrain;
}

// --- noise -------------------------------------------------------------------------------

function lattice(seed: number, x: number, y: number): number {
  let h = (seed ^ Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(seed: number, x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = lattice(seed, x0, y0);
  const b = lattice(seed, x0 + 1, y0);
  const c = lattice(seed, x0, y0 + 1);
  const d = lattice(seed, x0 + 1, y0 + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Fractal value noise in [0, 1]. */
export function fbm(seed: number, x: number, y: number, octaves: number): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let freq = 1;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(seed + o * 1013, x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}
