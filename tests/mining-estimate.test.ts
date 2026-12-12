/** AW-343, AW-344, AW-345: deposits in tonnes, the Mine menu's estimates, and the experience surface work earns. */
import { describe, expect, it } from "vitest";
import { BASE_STATS } from "../src/data/ship";
import {
  cargoTonnes,
  ENGINEERING_XP_PER_DRILL_HOUR,
  estimateWork,
  flyTo,
  fold,
  hexDistance,
  knowledge,
  land,
  landingAccess,
  newGame,
  workDeposit,
  World,
  xpByStation,
  xpGained,
  xpLine,
  type GameState,
} from "../src/sim";

function landNearBigDeposit(seed: number): { state: GameState; world: World; key: string } {
  const world = new World(seed);
  const state = newGame({ seed });
  expect(fold(state, world, "s0").ok).toBe(true);
  for (const body of world.system("s0").bodies.filter((b) => b.easy && landingAccess(b, BASE_STATS.ratings).ok)) {
    if (!flyTo(state, world, { bodyId: body.id }).ok) continue;
    const surface = world.surface(body.id);
    for (let region = 0; region < body.regions; region++) {
      const landing = surface.landing(region);
      const d = surface.deposits(region).find((x) => x.depthM <= BASE_STATS.drillMaxDepthM && x.tonnes > 60 && hexDistance(x, landing) < 12);
      if (!d) continue;
      expect(land(state, world, region).ok).toBe(true);
      knowledge(state, body.id, region).discovered.push(d.id);
      return { state, world, key: d.key };
    }
  }
  throw new Error("no deposit");
}

describe("mining estimates (AW-344)", () => {
  it("estimates a job without changing anything, and a trouble-free run matches it", () => {
    const { state, world, key } = landNearBigDeposit(42);
    const snapshot = JSON.stringify(state);
    const e = estimateWork(state, world, key, 25);
    if (!e.ok) throw new Error(e.reason);
    expect(JSON.stringify(state)).toBe(snapshot); // a dry run on a copy
    expect(e.value.tonnes).toBeGreaterThan(20);
    expect(e.value.minutes).toBeGreaterThan(60);
    expect(e.value.xp.engineering ?? 0).toBeGreaterThan(0);
    const full = estimateWork(state, world, key);
    if (!full.ok) throw new Error(full.reason);
    expect(full.value.tonnes).toBeGreaterThanOrEqual(e.value.tonnes);
    expect(full.value.minutes).toBeGreaterThan(e.value.minutes);
    // The real run can only take as long or longer (trouble costs time), and brings up about as much.
    const t0 = state.time;
    const hold0 = cargoTonnes(state.ship.cargo);
    const real = workDeposit(state, world, key, 25);
    if (!real.ok) throw new Error(real.reason);
    expect(cargoTonnes(state.ship.cargo) - hold0).toBeCloseTo(e.value.tonnes, 0);
    expect(state.time - t0).toBeGreaterThanOrEqual(e.value.minutes - 1);
  });
});

describe("experience from surface work (AW-345)", () => {
  it("says what the officers learned", () => {
    const { state, world, key } = landNearBigDeposit(42);
    const before = xpByStation(state);
    workDeposit(state, world, key, 10);
    const gained = xpGained(before, xpByStation(state));
    expect(gained.science ?? 0).toBeGreaterThan(0); // the core samples
    expect(gained.engineering ?? 0).toBeGreaterThan(0); // the drill
    expect(xpLine(gained)).toMatch(/^\+\d+ \w+(, \+\d+ \w+)* XP$/);
    expect(xpLine({})).toBe("");
  });

  it("engineers learn from hours at the drill, not just from its breakdowns (AW-349)", () => {
    const { state, world, key } = landNearBigDeposit(42);
    const before = state.stats.xpEarned?.engineering ?? 0;
    const e = estimateWork(state, world, key, 40);
    if (!e.ok) throw new Error(e.reason);
    // A trouble-free 40 t: the rig setup plus the drilling hours, and nothing from incidents.
    expect(e.value.xp.engineering ?? 0).toBeGreaterThan(2);
    workDeposit(state, world, key, 40);
    expect((state.stats.xpEarned?.engineering ?? 0) - before).toBeGreaterThan(2);
    expect(ENGINEERING_XP_PER_DRILL_HOUR).toBeGreaterThan(0);
  });

  it("the core samples report tonnes, not a grade (AW-343)", () => {
    const { state, world, key } = landNearBigDeposit(42);
    workDeposit(state, world, key, 5);
    const line = state.journal.find((e) => e.text.startsWith("Core samples:"))!.text;
    expect(line).toMatch(/t recoverable/);
    expect(line).not.toMatch(/grade/);
  });
});
