import { describe, expect, it } from "vitest";
import { BASE_STATS } from "../src/data/ship";
import {
  boardBoat,
  boatDock,
  boatMobility,
  canEnter,
  cargoTonnes,
  drill,
  findPath,
  knowledge,
  landingAccess,
  launchBoat,
  moveRoverTo,
  neighbors,
  newGame,
  prospect,
  putRoverAshore,
  roverMobility,
  SEA_ID_BASE,
  stowRover,
  Terrain,
  vehicleHome,
  vehicleMinutesMult,
  vehicleMismatch,
  vehicleOf,
  World,
  workDeposit,
  collectSample,
  effectiveStats,
  fetchBoatBlocker,
  officerAt,
  spareCellEnergy,
  RECALL_FUEL,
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
            const path = findPath(surface, dock, d, boatMobility());
            if (!path || path.length > 40) continue;
            const state = newGame({ seed: SEED });
            state.ship.upgrades.push("boat");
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

describe("the boat (AW-17)", () => {
  it("needs the upgrade and a shore", () => {
    const { world, state } = seaScenario();
    state.ship.upgrades = state.ship.upgrades.filter((u) => u !== "boat");
    expect(launchBoat(state, world).ok).toBe(false);
    state.ship.upgrades.push("boat");
    expect(boatDock(state, world)).not.toBeNull();
    expect(launchBoat(state, world).ok).toBe(true);
    const loc = state.location as { rover: { vehicle?: string } };
    expect(loc.rover.vehicle).toBe("boat");
  });

  it("dredges a seabed deposit and brings the haul home", () => {
    const { world, state, key } = seaScenario();
    const d = world.surface((state.location as { bodyId: string }).bodyId).deposit(key)!;
    // The rover can't work it.
    expect(launchBoat(state, world).ok).toBe(true);
    expect(moveRoverTo(state, world, d.x, d.y).ok).toBe(true);
    expect(prospect(state, world, key).ok).toBe(true);
    const r = drill(state, world, key, 3);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.tonnes).toBeGreaterThan(0);
    const dock = boatDock(state, world)!;
    expect(moveRoverTo(state, world, dock.x, dock.y).ok).toBe(true);
    const before = cargoTonnes(state.ship.cargo);
    expect(stowRover(state, world).ok).toBe(true);
    expect(cargoTonnes(state.ship.cargo)).toBeGreaterThan(before);
    expect((state.location as { rover: unknown }).rover).toBeNull();
  });

  it("the rover can't dredge, and the boat can't drill on land", () => {
    const { world, state, key, shore } = seaScenario();
    const loc = state.location as Extract<GameState["location"], { kind: "surface" }>;
    const d = world.surface(loc.bodyId).deposit(key)!;
    loc.rover = { x: shore.x, y: shore.y, energy: 100, cargo: {} };
    const r = prospect(state, world, key);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/boat/);
    loc.rover = { x: d.x, y: d.y, energy: 100, cargo: {}, vehicle: "boat" };
    const land = world.surface(loc.bodyId).deposits(loc.region).find((x) => x.id < SEA_ID_BASE && !x.hidden);
    if (land) {
      knowledge(state, loc.bodyId, loc.region).discovered.push(land.id);
      const l = prospect(state, world, land.key);
      expect(l.ok).toBe(false);
      if (!l.ok) expect(l.reason).toMatch(/rover ashore/);
    }
  });

  it("ferries the rover: put it ashore, drive, board again, stow both", () => {
    const { world, state } = seaScenario();
    expect(launchBoat(state, world, true).ok).toBe(true);
    const loc = state.location as Extract<GameState["location"], { kind: "surface" }>;
    expect(loc.roverAboard).toBeDefined();
    const surface = world.surface(loc.bodyId);
    const boat = loc.rover!;
    const ashore = neighbors(boat.x, boat.y).find((n) => findPath(surface, boat, n, roverMobility(state)) !== null || surface.terrainAt(n.x, n.y) === Terrain.plain)!;
    expect(putRoverAshore(state, world, ashore.x, ashore.y).ok).toBe(true);
    expect(vehicleOf(loc.rover!)).toBe("rover");
    expect(loc.parkedBoat).toBeDefined();
    expect(boardBoat(state, world).ok).toBe(true);
    expect(vehicleOf(loc.rover!)).toBe("boat");
    expect(stowRover(state, world).ok).toBe(true);
    expect(loc.rover).toBeNull();
    expect(loc.roverAboard).toBeUndefined();
  });

  it("auto-work runs seabed deposits with the boat", () => {
    const { world, state, key } = seaScenario();
    const before = cargoTonnes(state.ship.cargo);
    const r = workDeposit(state, world, key);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.tonnes).toBeGreaterThan(0);
    expect(cargoTonnes(state.ship.cargo)).toBeGreaterThan(before);
  });

  it("samples sea life where there is some", () => {
    const world = new World(SEED);
    const body = world.galaxy.systems
      .flatMap((s) => world.system(s.id).bodies)
      .find((b) => b.life && (b.kind === "ocean" || b.kind === "terrestrial") && world.surface(b.id).flora(0).some((f) => f.id >= SEA_ID_BASE));
    expect(body).toBeDefined();
    if (!body) return;
    const site = world.surface(body.id).flora(0).find((f) => f.id >= SEA_ID_BASE)!;
    const state = newGame({ seed: SEED });
    state.ship.upgrades.push("boat");
    state.location = { kind: "surface", systemId: body.id.split(".")[0]!, bodyId: body.id, region: 0, rover: { x: site.x, y: site.y, energy: 140, cargo: {}, vehicle: "boat" }, ship: { x: 0, y: 0 }, globalCoords: true };
    knowledge(state, body.id, 0).floraFound.push(site.id);
    expect(collectSample(state, world, site.key).ok).toBe(true);
  });
});

describe("boat UI helpers (AW-17)", () => {
  it("vehicleMismatch matches sites to vehicles", () => {
    expect(vehicleMismatch(null, true, "deposit")).toMatch(/boat/);
    expect(vehicleMismatch("rover", true, "plants")).toMatch(/boat/);
    expect(vehicleMismatch("boat", false, "deposit")).toMatch(/ashore/);
    expect(vehicleMismatch("boat", true, "deposit")).toBeNull();
    expect(vehicleMismatch("rover", false, "plants")).toBeNull();
  });

  it("vehicleHome: the boat heads to its dock, a rover to the moored boat, otherwise the ship", () => {
    const { world, state, shore } = seaScenario();
    expect(vehicleHome(state, world)).toEqual(shore);
    expect(launchBoat(state, world, true).ok).toBe(true);
    expect(vehicleHome(state, world)).toEqual(boatDock(state, world));
    const loc = state.location as { rover: { x: number; y: number } | null; parkedBoat?: { x: number; y: number } };
    const boat = { x: loc.rover!.x, y: loc.rover!.y };
    const spot = neighbors(boat.x, boat.y).find((n) => canEnter(world.surface((state.location as { bodyId: string }).bodyId), n.x, n.y, roverMobility(state)));
    expect(spot).toBeDefined();
    expect(putRoverAshore(state, world, spot!.x, spot!.y).ok).toBe(true);
    expect(vehicleHome(state, world)).toEqual(boat);
  });

  it("vehicleMinutesMult: drive motors speed the rover, not the boat", () => {
    const { world, state } = seaScenario();
    state.ship.upgrades.push("roverMotors");
    expect(vehicleMinutesMult(state)).toBeLessThan(1);
    expect(launchBoat(state, world).ok).toBe(true);
    expect(vehicleMinutesMult(state)).toBe(1);
  });
});

/** A plain hex the ship can stand on between two waters the boat can't otherwise sail between. */
function twoLakeScenario(): { world: World; state: GameState; shore: Vec2; a: Vec2; b: Vec2 } {
  for (const seed of [SEED, 7, 2026, 1, 2, 3]) {
    const world = new World(seed);
    for (const sys of world.galaxy.systems) {
      for (const body of world.system(sys.id).bodies) {
        if (body.kind !== "terrestrial") continue;
        if (!landingAccess(body, BASE_STATS.ratings).ok) continue;
        const surface = world.surface(body.id);
        for (let region = 0; region < Math.min(body.regions, 4); region++) {
          const o = surface.origin(region);
          for (let y = o.y + 2; y < o.y + 46; y++) {
            for (let x = o.x + 2; x < o.x + 46; x++) {
              if (surface.terrainAt(x, y) !== Terrain.plain) continue;
              const wet = neighbors(x, y).filter((n) => surface.terrainAt(n.x, n.y) === Terrain.liquid);
              for (const a of wet) {
                for (const b of wet) {
                  if (a === b || findPath(surface, a, b, boatMobility())) continue; // already joined by water
                  const state = newGame({ seed });
                  state.ship.upgrades.push("boat");
                  state.location = { kind: "surface", systemId: sys.id, bodyId: body.id, region, rover: null, ship: { x, y }, globalCoords: true };
                  return { world, state, shore: { x, y }, a, b };
                }
              }
            }
          }
        }
      }
    }
  }
  throw new Error("no two-lake shore on these seeds");
}

describe("a ship between two waters (AW-245)", () => {
  it("the boat can pass over the ship's hex into the other water, but not stop there", () => {
    const { world, state, shore, a, b } = twoLakeScenario();
    expect(launchBoat(state, world, false, a).ok).toBe(true);
    const loc = state.location as { rover: { x: number; y: number } | null };
    expect(loc.rover).toMatchObject(a);
    expect(moveRoverTo(state, world, shore.x, shore.y).ok).toBe(false);
    const r = moveRoverTo(state, world, b.x, b.y);
    if (!r.ok) throw new Error(r.reason);
    expect(loc.rover).toMatchObject(b);
    // Home is now the water on this side, and the boat stows from here.
    expect(vehicleHome(state, world)).toEqual(b);
    expect(stowRover(state, world).ok).toBe(true);
  });

  it("launches into the water nearest where it's headed", () => {
    const { world, state, b } = twoLakeScenario();
    expect(launchBoat(state, world, false, b).ok).toBe(true);
    expect((state.location as { rover: Vec2 | null }).rover).toMatchObject(b);
  });
});

describe("boat follow-ups (AW-369 to AW-372)", () => {
  /** Launch with the rover, put it ashore, and bring the rover back to the ship's own hex overland. */
  function roverHomeBoatMoored() {
    const { world, state } = seaScenario();
    expect(launchBoat(state, world, true).ok).toBe(true);
    const loc = state.location as Extract<GameState["location"], { kind: "surface" }>;
    const boat = loc.rover!;
    const ashore = neighbors(boat.x, boat.y).find((n) => canEnter(world.surface(loc.bodyId), n.x, n.y, roverMobility(state)))!;
    expect(putRoverAshore(state, world, ashore.x, ashore.y).ok).toBe(true);
    loc.rover = { ...loc.rover!, x: loc.ship!.x, y: loc.ship!.y };
    return { world, state, loc };
  }

  it("a rover put ashore heads home to the moored boat, not the ship", () => {
    const { world, state } = seaScenario();
    launchBoat(state, world, true);
    const loc = state.location as Extract<GameState["location"], { kind: "surface" }>;
    const boat = loc.rover!;
    const ashore = neighbors(boat.x, boat.y).find((n) => canEnter(world.surface(loc.bodyId), n.x, n.y, roverMobility(state)))!;
    putRoverAshore(state, world, ashore.x, ashore.y);
    expect(vehicleHome(state, world)).toEqual({ x: boat.x, y: boat.y });
  });

  it("stowing at the ship fetches a boat left moored, for the recall fuel and time", () => {
    const { world, state, loc } = roverHomeBoatMoored();
    const fuel = state.ship.fuel;
    const t = state.time;
    expect(fetchBoatBlocker(state)).toBeNull();
    expect(stowRover(state, world).ok).toBe(true);
    expect(state.ship.fuel).toBeCloseTo(fuel - RECALL_FUEL);
    expect(state.time - t).toBeGreaterThanOrEqual(3 * 60);
    expect(loc.parkedBoat).toBeUndefined();
    expect(loc.rover).toBeNull();
  });

  it("without the fuel to fetch it, the boat has to be sailed home", () => {
    const { world, state, loc } = roverHomeBoatMoored();
    state.ship.fuel = RECALL_FUEL / 2;
    expect(fetchBoatBlocker(state)).toMatch(/sail it home/);
    expect(stowRover(state, world).ok).toBe(false);
    expect(loc.parkedBoat).toBeDefined();
  });

  it("boat cells add range, and boat motors speed the boat (not the rover)", () => {
    const { world, state } = seaScenario();
    const before = effectiveStats(state).boatEnergy;
    state.ship.upgrades.push("boatCells", "boatMotors");
    expect(effectiveStats(state).boatEnergy).toBe(before + 100);
    launchBoat(state, world);
    expect(vehicleMinutesMult(state)).toBeCloseTo(0.75);
    expect(effectiveStats(state).roverDriveTime).toBe(1);
  });
});

describe("vehicle perks serve the boat too (AW-374)", () => {
  it("Power Management, Vehicle Overhaul and Ground Navigator raise the boat's energy, cargo and speed", () => {
    const { world, state } = seaScenario();
    const before = effectiveStats(state);
    officerAt(state, "engineering")!.perks = ["power-management", "rover-overhaul"];
    officerAt(state, "navigation")!.perks = ["ground-navigator"];
    const after = effectiveStats(state);
    expect(after.boatEnergy).toBe(Math.round(before.boatEnergy * 1.15));
    expect(after.boatCargoT).toBe(Math.round(before.boatCargoT * 1.25));
    launchBoat(state, world);
    expect(vehicleMinutesMult(state)).toBeCloseTo(0.85);
  });

  it("Long Shifts sends a spare cell pack out with the boat, sized to the boat's cells", () => {
    const { world, state } = seaScenario();
    officerAt(state, "engineering")!.perks = ["long-shifts"];
    launchBoat(state, world, true);
    const loc = state.location as Extract<GameState["location"], { kind: "surface" }>;
    expect(spareCellEnergy(state, loc.rover!)).toBeCloseTo(effectiveStats(state).boatEnergy * 0.5);
    expect(loc.roverAboard?.spareCells).toBe(true);
  });
});
