/** The amphibious rover (AW-376): the survey boat folded into the rover. */
import { describe, expect, it } from "vitest";
import { BASE_STATS } from "../src/data/ship";
import {
  buyUpgrade,
  canEnter,
  cargoTonnes,
  collectSample,
  deployRover,
  deserialize,
  drill,
  effectiveStats,
  findPath,
  knowledge,
  landingAccess,
  moveRoverTo,
  neighbors,
  newGame,
  prospect,
  roverMobility,
  SEA_ID_BASE,
  serialize,
  SHORE_STEP,
  stepCost,
  stowRover,
  Terrain,
  WATER_STEP,
  wetSiteBlocker,
  World,
  workDeposit,
  waterOnlyMobility,
  type Body,
  type GameState,
  type Vec2,
} from "../src/sim";

const SEED = 42;

/** A landable world with a seabed deposit that's reachable by water from a shore the ship can stand on. */
function seaScenario(): { world: World; state: GameState; body: Body; region: number; key: string; shore: Vec2 } {
  for (const seed of [SEED, 7, 2026, 1, 2, 3, 4, 5]) {
    const found = seaScenarioOn(seed);
    if (found) return found;
  }
  throw new Error("no sea scenario on these seeds");
}

function seaScenarioOn(SEED: number): { world: World; state: GameState; body: Body; region: number; key: string; shore: Vec2 } | null {
  const world = new World(SEED);
  for (const sys of world.galaxy.systems) {
    for (const body of world.system(sys.id).bodies) {
      if (body.kind !== "ocean" && body.kind !== "terrestrial") continue;
      if (!landingAccess(body, BASE_STATS.ratings).ok) continue;
      const surface = world.surface(body.id);
      for (let region = 0; region < Math.min(body.regions, 6); region++) {
        const sea = surface.deposits(region).filter((d) => d.id >= SEA_ID_BASE && d.depthM <= BASE_STATS.drillMaxDepthM);
        if (sea.length === 0) continue;
        const d = sea[0]!;
        const o = surface.origin(region);
        for (let y = o.y + 1; y < o.y + 47; y++) {
          for (let x = o.x + 1; x < o.x + 47; x++) {
            if (surface.terrainAt(x, y) !== Terrain.plain) continue;
            const dock = neighbors(x, y).find((n) => surface.terrainAt(n.x, n.y) === Terrain.liquid);
            if (!dock) continue;
            const path = findPath(surface, dock, d, waterOnlyMobility());
            if (!path || path.length > 40) continue;
            const state = newGame({ seed: SEED });
            state.ship.upgrades.push("boat"); // the amphibious conversion
            state.location = { kind: "surface", systemId: sys.id, bodyId: body.id, region, rover: null, ship: { x, y }, globalCoords: true };
            knowledge(state, body.id, region).discovered.push(d.id);
            return { world, state, body, region, key: d.key, shore: { x, y } };
          }
        }
      }
    }
  }
  return null;
}

describe("ocean worlds (AW-17)", () => {
  it("are open to landing, and mostly sea with islands", () => {
    const world = new World(SEED);
    const oceans = world.galaxy.systems.flatMap((s) => world.system(s.id).bodies).filter((b) => b.kind === "ocean");
    expect(oceans.length).toBeGreaterThan(0);
    for (const b of oceans) expect(landingAccess(b, { ...BASE_STATS.ratings, maxGravityG: 9, maxPressureAtm: 999, maxTempC: 999, minTempC: -999, maxRadiation: 9, corrosionProof: true }).ok).toBe(true);
    const b = oceans[0]!;
    const map = world.region(b.id, 0);
    const water = map.terrain.filter((t) => t === Terrain.liquid).length / map.terrain.length;
    expect(water).toBeGreaterThan(0.5);
  });
});

describe("the amphibious rover (AW-376)", () => {
  it("stays ashore without the conversion", () => {
    const { world, state, key, shore } = seaScenario();
    state.ship.upgrades = state.ship.upgrades.filter((u) => u !== "boat");
    const loc = state.location as Extract<GameState["location"], { kind: "surface" }>;
    const d = world.surface(loc.bodyId).deposit(key)!;
    expect(roverMobility(state, world).swim).toBeUndefined();
    expect(wetSiteBlocker(state, world, loc.bodyId, d, "deposit")).toMatch(/amphibious/);
    expect(deployRover(state, world).ok).toBe(true);
    expect(findPath(world.surface(loc.bodyId), shore, d, roverMobility(state, world))).toBeNull();
    expect(moveRoverTo(state, world, d.x, d.y).ok).toBe(false);
  });

  it("drives out over the water, dredges a seabed deposit and brings the haul home", () => {
    const { world, state, key } = seaScenario();
    const d = world.surface((state.location as { bodyId: string }).bodyId).deposit(key)!;
    expect(deployRover(state, world).ok).toBe(true);
    const moved = moveRoverTo(state, world, d.x, d.y);
    if (!moved.ok) throw new Error(moved.reason);
    expect(moved.value.stopped).toBeNull();
    expect(prospect(state, world, key).ok).toBe(true);
    const r = drill(state, world, key, 3);
    if (!r.ok) throw new Error(r.reason);
    expect(r.value.tonnes).toBeGreaterThan(0);
    expect(state.journal.some((j) => j.text.startsWith("Dredged"))).toBe(true);
    const ship = (state.location as { ship: Vec2 }).ship;
    expect(moveRoverTo(state, world, ship.x, ship.y).ok).toBe(true);
    const before = cargoTonnes(state.ship.cargo);
    expect(stowRover(state, world).ok).toBe(true);
    expect(cargoTonnes(state.ship.cargo)).toBeGreaterThan(before);
  });

  it("open water is a little slower than plains, and crossing the shoreline costs extra", () => {
    const { world, state, shore } = seaScenario();
    const surface = world.surface((state.location as { bodyId: string }).bodyId);
    const wet = neighbors(shore.x, shore.y).find((n) => surface.terrainAt(n.x, n.y) === Terrain.liquid)!;
    const far = neighbors(wet.x, wet.y).find((n) => surface.terrainAt(n.x, n.y) === Terrain.liquid)!;
    const m = roverMobility(state, world);
    expect(canEnter(surface, wet.x, wet.y, m)).toBe(true);
    expect(stepCost(surface, far.x, far.y, m, wet)).toEqual({ minutes: WATER_STEP.minutes, energy: WATER_STEP.energy });
    expect(stepCost(surface, wet.x, wet.y, m, shore)).toEqual({ minutes: WATER_STEP.minutes + SHORE_STEP.minutes, energy: WATER_STEP.energy + SHORE_STEP.energy });
    expect(stepCost(surface, shore.x, shore.y, m, wet).minutes).toBeGreaterThan(8);
    expect(WATER_STEP.minutes).toBeGreaterThan(8); // plains
    expect(WATER_STEP.minutes).toBeLessThan(20); // rough ground
  });

  it("the crew's Work routine runs seabed deposits from the ship, wherever it landed", () => {
    const { world, state, key } = seaScenario();
    const before = cargoTonnes(state.ship.cargo);
    const r = workDeposit(state, world, key);
    if (!r.ok) throw new Error(r.reason);
    expect(r.value.tonnes).toBeGreaterThan(0);
    expect(cargoTonnes(state.ship.cargo)).toBeGreaterThan(before);
  });

  it("samples sea life from the water", () => {
    const world = new World(SEED);
    const body = world.galaxy.systems
      .flatMap((s) => world.system(s.id).bodies)
      .find((b) => b.life && (b.kind === "ocean" || b.kind === "terrestrial") && world.surface(b.id).flora(0).some((f) => f.id >= SEA_ID_BASE));
    expect(body).toBeDefined();
    if (!body) return;
    const site = world.surface(body.id).flora(0).find((f) => f.id >= SEA_ID_BASE)!;
    const state = newGame({ seed: SEED });
    state.location = { kind: "surface", systemId: body.id.split(".")[0]!, bodyId: body.id, region: 0, rover: { x: site.x, y: site.y, energy: 100, cargo: {} }, ship: { x: 0, y: 0 }, globalCoords: true };
    knowledge(state, body.id, 0).floraFound.push(site.id);
    expect(collectSample(state, world, site.key).ok).toBe(false);
    state.ship.upgrades.push("boat");
    expect(collectSample(state, world, site.key).ok).toBe(true);
  });

  it("sells the conversion and the sealed hull; the old boat kits are retired", () => {
    const s = newGame({ seed: SEED });
    s.credits = 100_000;
    expect(buyUpgrade(s, "boatCells").ok).toBe(false);
    expect(buyUpgrade(s, "acidLining").ok).toBe(false);
    expect(buyUpgrade(s, "cryoFloats2").ok).toBe(false);
    expect(buyUpgrade(s, "boat").ok).toBe(true);
    expect(buyUpgrade(s, "cryoFloats").ok).toBe(true);
    // The yard fits them in turn; once fitted, the rover is amphibious and sealed.
    s.ship.upgrades.push("boat", "cryoFloats");
    expect(effectiveStats(s).amphibious).toBe(true);
    expect(effectiveStats(s).sealedHull).toBe(true);
  });
});

describe("old saves with a boat (AW-376)", () => {
  /** A save from before the merge: boat gear bought at the old prices, and the boat out with the rover on deck. */
  function oldSave(): { json: string; credits: number } {
    const { state } = seaScenario();
    const loc = state.location as Extract<GameState["location"], { kind: "surface" }>;
    const old = state as unknown as Record<string, unknown>;
    delete old.amphibiousMerge;
    state.ship.upgrades.push("cryoFloats", "acidLining", "boatCells");
    (state.ship as unknown as Record<string, unknown>).boatEnergy = 80;
    const raw = loc as unknown as Record<string, unknown>;
    raw.rover = { x: 1, y: 1, energy: 50, cargo: { copper: 4 }, vehicle: "boat", specimens: { "x|lantern eel": 1 } };
    raw.roverAboard = { x: 1, y: 1, energy: 70, cargo: { ironNickel: 2 } };
    return { json: serialize(state), credits: state.credits };
  }

  it("turns the boat into the conversion and the sea kits into the sealed hull, refunding the rest once", () => {
    const { json, credits } = oldSave();
    const s = deserialize(json);
    expect(s.ship.upgrades).toEqual(expect.arrayContaining(["boat", "cryoFloats"]));
    expect(s.ship.upgrades).not.toContain("acidLining");
    expect(s.ship.upgrades).not.toContain("boatCells");
    // Paid 22,000 + 18,000 + 20,000 + 8,000; the conversion and sealed hull are worth 22,000 now.
    expect(s.credits - credits).toBe(46_000);
    expect(s.amphibiousMerge).toBe(true);
    // Loading it again refunds nothing more.
    expect(deserialize(serialize(s)).credits).toBe(s.credits);
  });

  it("brings everything aboard the boat and the rover on its deck into the ship", () => {
    const { json } = oldSave();
    const s = deserialize(json);
    const loc = s.location as unknown as Record<string, unknown>;
    expect(loc.rover).toBeNull();
    expect(loc.roverAboard).toBeUndefined();
    expect(s.ship.cargo.copper ?? 0).toBeGreaterThanOrEqual(4);
    expect(s.ship.cargo.ironNickel ?? 0).toBeGreaterThanOrEqual(2);
    expect(s.ship.specimens?.["x|lantern eel"]).toBe(1);
    expect((s.ship as unknown as Record<string, unknown>).boatEnergy).toBeUndefined();
  });

  it("a new career never gets the refund", () => {
    const s = newGame({ seed: SEED });
    s.ship.upgrades.push("boat");
    expect(deserialize(serialize(s)).credits).toBe(s.credits);
  });
});
