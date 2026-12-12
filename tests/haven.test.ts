/** AW-295: fuel to the nearest place to refuel: a friendly outpost counts, and a damaged drive's thirst is priced in. */
import { describe, expect, it } from "vitest";
import { effectiveStats, fuelToGetHome, landingAccess, fuelToIntrepid, foldPlan, havens, nearestHaven, newGame, outposts, rescueQuote, World, type GameState } from "../src/sim";

const SEED = 42;
const world = new World(SEED);
// An outpost not run by the Freebooters (their dens only clear captains they know), on a world the starter ship can
// land on (AW-354: a pad it can't reach is no haven).
const starter = effectiveStats(newGame({ seed: SEED })).ratings;
const outpost = outposts(world).find((o) => o.clan !== "freebooters" && landingAccess(world.body(o.bodyId).body, starter).ok)!;

/** Parked in orbit of the outpost's world, with money to spare. */
function besideOutpost(): GameState {
  const s = newGame({ seed: SEED });
  s.location = { kind: "space", systemId: outpost.systemId, pos: { x: 0, y: 0 }, orbiting: outpost.bodyId };
  s.credits = 100_000;
  return s;
}

describe("the nearest haven (AW-295)", () => {
  it("counts a friendly outpost in reach: no distress call when it's closer than the Intrepid", () => {
    const s = besideOutpost();
    const home = fuelToIntrepid(s, world);
    const haven = nearestHaven(s, world);
    expect(haven.kind).toBe("outpost");
    expect(haven.fuel).toBeLessThan(home);
    s.ship.fuel = (haven.fuel + home) / 2; // short of the Intrepid, but enough for the outpost
    expect(fuelToGetHome(s, world)).toBe(haven.fuel);
    expect(rescueQuote(s, world)).toBeNull();
  });

  it("leaves out an outpost whose clan won't deal with you, or whose fuel you can't pay for", () => {
    const hostile = besideOutpost();
    hostile.reputation = { ...(hostile.reputation ?? {}), [outpost.clan]: -100 };
    expect(havens(hostile, world).some((h) => h.outpost?.id === outpost.id)).toBe(false);
    const broke = besideOutpost();
    broke.credits = 0;
    expect(nearestHaven(broke, world).kind).toBe("intrepid");
  });

  it("prices in a damaged drive, as the fold itself does", () => {
    const s = besideOutpost();
    s.credits = 0; // the Intrepid, so the fold home is part of it
    const healthy = fuelToIntrepid(s, world);
    s.ship.damage = { hull: 0, drives: 50, weapons: 0, sensors: 0 };
    const damaged = fuelToIntrepid(s, world);
    expect(damaged).toBeCloseTo(healthy * 1.25, 0);
    // The estimate's fold part matches what the fold will actually cost.
    const fold = foldPlan(s, world, "intrepid").fuel;
    expect(damaged).toBeGreaterThanOrEqual(fold);
  });
});

describe("a den as a haven (AW-305)", () => {
  it("a friendly den in your system counts, if your credits and hold buy some fuel there", async () => {
    const { pirateScenario, land, currentOutpost } = await import("../src/sim");
    const s = pirateScenario()!;
    const w = new World(s.seed, s.worldGen);
    const region = Number(/region (\d+)/.exec(s.journal.at(-1)!.text)![1]) - 1;
    expect(land(s, w, region).ok).toBe(true);
    const den = currentOutpost(s, w)!;
    s.location = { kind: "space", systemId: den.systemId, pos: { x: 0, y: 0 }, orbiting: den.bodyId };
    s.ship.fuel = 2;
    s.credits = 5_000;
    expect(nearestHaven(s, w).outpost?.id).toBe(den.id);
    expect(rescueQuote(s, w)).toBeNull();
    // Broke, but with a hold the fence will buy: still a way out.
    s.credits = 0;
    s.ship.cargo = { platinum: 20 };
    expect(nearestHaven(s, w).outpost?.id).toBe(den.id);
  });
});
