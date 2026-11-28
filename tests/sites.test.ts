/** AW-298: one deposit, one plant per hex; and the pirate test scenario (AW-297). */
import { describe, expect, it } from "vitest";
import { currentOutpost, hullBlockers, land, pirateScenario, World } from "../src/sim";

describe("one site of a kind per hex (AW-298)", () => {
  it("no two deposits, and no two plants, share a hex", () => {
    const world = new World(42);
    let checked = 0;
    for (const s of world.galaxy.systems) {
      for (const b of world.system(s.id).bodies) {
        for (let r = 0; r < Math.min(b.regions, 6); r++) {
          const m = world.region(b.id, r);
          for (const sites of [m.deposits, m.flora]) {
            const at = sites.map((d) => `${d.x},${d.y}`);
            expect(new Set(at).size, `${b.id} region ${r}`).toBe(at.length);
          }
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe("the pirate test scenario (AW-297)", () => {
  it("starts in orbit over a den's world, cleared to land and able to buy the Corsair there", () => {
    expect(pirateScenario(42)).toBeNull(); // seed 42 has no den the stock freighter can land on
    const state = pirateScenario();
    if (!state) throw new Error("no seed with a landable den");
    const world = new World(state.seed, state.worldGen);
    const loc = state.location as { kind: string; orbiting: string };
    expect(loc.kind).toBe("space");
    const den = world.galaxy.systems.length > 0 ? (state.journal.at(-1)?.text ?? "") : "";
    expect(den).toMatch(/Test scenario/);
    const region = Number(/region (\d+)/.exec(den)![1]) - 1;
    const r = land(state, world, region);
    if (!r.ok) throw new Error(r.reason);
    expect(currentOutpost(state, world)?.clan).toBe("freebooters");
    expect(hullBlockers(state, "corsair")).toEqual([]);
  });
});
