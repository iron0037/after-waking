/** Fixes from the December audit: AW-350 (job ids), AW-353 (stowing samples), AW-354 (havens you can't land at). */
import { describe, expect, it } from "vitest";
import {
  acceptContract,
  advanceTime,
  dedupeContractIds,
  DEFAULT_UNIVERSE,
  deserialize,
  effectiveStats,
  havens,
  landingAccess,
  newGame,
  outposts,
  refreshOutpostBoard,
  serialize,
  universeSeed,
  unloadingText,
  World,
  type GameState,
  type Outpost,
} from "../src/sim";
import { DAY } from "../src/sim/units";

const SEED = universeSeed(42, { ...DEFAULT_UNIVERSE, outposts: 7 });
const world = new World(SEED);

function landedAt(o: Outpost, s: GameState): GameState {
  s.location = { kind: "surface", systemId: o.systemId, bodyId: o.bodyId, region: o.region, rover: null, ship: o.pad, globalCoords: true };
  return s;
}

describe("job ids never repeat (AW-350)", () => {
  it("refreshing one board after another can't hand out an id the other board holds", () => {
    const s = newGame({ seed: SEED });
    const [a, b] = outposts(world).filter((o) => o.clan !== "freebooters");
    refreshOutpostBoard(s, world, landedAt(a!, s) && a!);
    refreshOutpostBoard(s, world, landedAt(b!, s) && b!);
    advanceTime(s, 61 * DAY);
    landedAt(a!, s);
    refreshOutpostBoard(s, world, a!);
    const ids = s.contracts.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    // And each of A's offers signs at A.
    for (const c of s.contracts.filter((c) => c.postedAt === a!.id && c.status === "offered")) {
      expect(acceptContract(s, c.id).ok, c.title).toBe(true);
    }
  });

  it("a save already holding two jobs with one id gets them apart, keeping the signed one's id", () => {
    const s = newGame({ seed: SEED });
    const base = s.contracts[0]!;
    s.contracts.push({ ...base, id: "outpost-6", status: "offered", postedAt: "x" }, { ...base, id: "outpost-6", status: "active", postedAt: "y" });
    delete s.contractSerial;
    const back = deserialize(serialize(s));
    const sixes = back.contracts.filter((c) => c.id === "outpost-6");
    expect(sixes).toHaveLength(1);
    expect(sixes[0]!.status).toBe("active");
    expect(new Set(back.contracts.map((c) => c.id)).size).toBe(back.contracts.length);
    dedupeContractIds(back); // idempotent
    expect(back.contracts.filter((c) => c.id === "outpost-6")).toHaveLength(1);
  });
});

describe("stowing the rover reports samples too (AW-353)", () => {
  it("names samples moved to the racks, not 0.0 t", () => {
    expect(unloadingText({ unloaded: 0, jettisoned: 0, samples: 1, samplesReleased: 0 })).toBe("Unloaded 1 sample into the racks.");
    expect(unloadingText({ unloaded: 4.2, jettisoned: 0, samples: 2, samplesReleased: 0 })).toBe("Unloaded 4.2 t into the hold and 2 samples into the racks.");
    expect(unloadingText({ unloaded: 0, jettisoned: 0, samples: 0, samplesReleased: 0 })).toMatch(/nothing/);
  });
});

describe("a haven has to be somewhere the ship can land (AW-354)", () => {
  it("an outpost on a world too hot for the hull doesn't count, so the rescue call stays open", () => {
    // Find an outpost the starter ship can't set down at (in a gen-9 galaxy: gen 10 doesn't build them, AW-357).
    for (let seed = 1; seed <= 20; seed++) {
      const s = newGame({ seed });
      s.worldGen = 9;
      const w = new World(s.seed, 9);
      const o = outposts(w).find((x) => x.clan !== "freebooters" && !landingAccess(w.body(x.bodyId).body, effectiveStats(s).ratings).ok);
      if (!o) continue;
      s.location = { kind: "space", systemId: o.systemId, pos: { x: 0, y: 0 }, orbiting: o.bodyId };
      s.credits = 100_000;
      expect(havens(s, w).some((h) => h.outpost?.id === o.id)).toBe(false);
      return;
    }
    throw new Error("no unlandable outpost in seeds 1-20");
  });
});
