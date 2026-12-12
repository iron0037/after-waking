/**
 * Everything derivable from the galaxy seed, cached. Nothing in here is saved: a World is
 * rebuilt from GameState.seed on load.
 */
import { BodySurface } from "./bodysurface";
import { findBody, generateSystem, type Body, type SystemDetail, WORLD_GEN_LATEST } from "./bodies";
import { climateOf } from "../data/catalog";
import { generateGalaxy, INTREPID_POS, type Galaxy } from "./galaxy";
import { dist } from "./units";
import { generateRegion, type RegionMap } from "./surface";

/** Rover routes and the surface camera span several regions; keep plenty cached (each is small). */
const REGION_CACHE_LIMIT = 96;

export class World {
  readonly galaxy: Galaxy;
  private readonly systems = new Map<string, SystemDetail>();
  private readonly regions = new Map<string, RegionMap>();
  private readonly surfaces = new Map<string, BodySurface>();

  /** `gen`: which world generator built this universe (saves remember theirs; see WORLD_GEN_LATEST). */
  constructor(
    readonly seed: number,
    readonly gen: number = WORLD_GEN_LATEST,
  ) {
    this.galaxy = generateGalaxy(seed, undefined, gen);
  }

  system(systemId: string): SystemDetail {
    if (this.gen >= 9 && !this.mossPlaced) this.placeSongMoss();
    let detail = this.systems.get(systemId);
    if (!detail) {
      const sys = this.galaxy.systems.find((s) => s.id === systemId);
      if (!sys) throw new Error(`Unknown system ${systemId}`);
      detail = generateSystem(this.seed, sys, this.gen);
      this.systems.set(systemId, detail);
    }
    return detail;
  }

  private mossPlaced = false;

  /**
   * Generation 9 (AW-338): song moss, the Covenant's hardest clue, is sure to grow somewhere. It goes on the nearest
   * temperate living world beyond the charted stars ("a world nobody from Earth had ever seen"), marked before any
   * of its plants are asked for.
   */
  private placeSongMoss(): void {
    this.mossPlaced = true;
    // The home stars only as a last resort.
    const stars = [...this.galaxy.systems].sort((a, b) => Number(!!a.home) - Number(!!b.home) || dist(a.pos, INTREPID_POS) - dist(b.pos, INTREPID_POS));
    const land = stars.flatMap((sys) => this.system(sys.id).bodies.filter((b) => b.life && !b.sea && b.regions > 0 && b.surface !== "none").map((b) => ({ sys, b })));
    // Best: temperate and uncharted; then temperate anywhere; then the mildest land life there is.
    const host =
      land.find(({ sys, b }) => !sys.charted && climateOf(b.tempC) === "temperate") ??
      land.find(({ b }) => climateOf(b.tempC) === "temperate") ??
      land.find(({ b }) => climateOf(b.tempC) === "warm") ??
      land[0];
    if (host) host.b.songMoss = true;
  }

  /** Body ids are prefixed with their system id: "s3.p2.m1" lives in "s3". */
  body(bodyId: string): { detail: SystemDetail; body: Body } {
    const detail = this.system(bodyId.split(".")[0] as string);
    return { detail, body: findBody(detail, bodyId) };
  }

  /** The whole surface of a world in planet-wide coordinates, stitched from its regions. */
  surface(bodyId: string): BodySurface {
    let surface = this.surfaces.get(bodyId);
    if (!surface) {
      surface = new BodySurface(this.body(bodyId).body, (r) => this.region(bodyId, r));
      this.surfaces.set(bodyId, surface);
    }
    return surface;
  }

  region(bodyId: string, region: number): RegionMap {
    const key = `${bodyId}#${region}`;
    let map = this.regions.get(key);
    if (!map) {
      map = generateRegion(this.seed, this.body(bodyId).body, region);
      if (this.regions.size >= REGION_CACHE_LIMIT) {
        const oldest = this.regions.keys().next().value;
        if (oldest !== undefined) this.regions.delete(oldest);
      }
      this.regions.set(key, map);
    }
    return map;
  }
}
