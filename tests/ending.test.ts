/** AW-166 / AW-199: the Return ending and the career report. */
import { describe, expect, it } from "vitest";
import {
  ANOMALY_REWARD,
  anomalyProbeBlockers,
  anomalyStage,
  deepSites,
  endingText,
  isFinished,
  newGame,
  probeAnomaly,
  reportAnomaly,
  volunteerBlockers,
  volunteerForAnomaly,
  World,
  awardClue,
  buyUpgrade,
  covenantWhisper,
  crossEdgeBlockers,
  crossTheEdge,
  dist,
  edgeLy,
  EDGE_MARGIN_LY,
  BLIND_FOLD_RANGE,
  deepPointBlockers,
  emergenceKnown,
  emergenceZone,
  INTREPID_POS,
  regionRareSpecies,
  scanDeep,
  foldPlan,
  deepId,
  isBlindFold,
  specimensCollected,
  serialize,
  deserialize,
  type GameState,
  trueAwakening,
} from "../src/sim";
import { CLUES } from "../src/data/clues";
import { RESEARCH_BY_ID } from "../src/data/research";
import { UPGRADES_BY_ID } from "../src/data/ship";

const world = new World(42);
const mouth = deepSites(world).find((s) => s.kind === "anomaly")!;

function atMouth(): GameState {
  const state = newGame({ seed: 42 });
  state.location = { kind: "deep", pos: { ...mouth.pos } };
  state.deepKnown = { anomaly: "known" };
  return state;
}

describe("the Return ending (AW-166)", () => {
  it("probe, report, volunteer: the career ends with a report", () => {
    const state = atMouth();
    expect(anomalyStage(state)).toBe("found");
    expect(anomalyProbeBlockers(state, world)[0]).toMatch(/probe bay/);
    state.ship.upgrades.push("probeBay");
    state.ship.probes = 1;
    expect(anomalyProbeBlockers(state, world)).toEqual([]);
    expect(probeAnomaly(state, world).ok).toBe(true);
    expect(state.ship.probes).toBe(0);
    expect(anomalyStage(state)).toBe("probed");
    expect(probeAnomaly(state, world).ok).toBe(false);

    // The council meets aboard the Intrepid.
    expect(reportAnomaly(state).ok).toBe(false);
    state.location = { kind: "intrepid" };
    const credits = state.credits;
    expect(reportAnomaly(state).ok).toBe(true);
    expect(state.credits).toBe(credits + ANOMALY_REWARD);
    expect(anomalyStage(state)).toBe("reported");

    expect(volunteerBlockers(state)).toEqual([]);
    state.stats.tonnesMined = 1234;
    const r = volunteerForAnomaly(state, world);
    if (!r.ok) throw new Error(r.reason);
    expect(isFinished(state)).toBe(true);
    expect(r.value.id).toBe("return");
    expect(r.value.report.tonnesMined).toBe(1234);
    expect(r.value.report.compendium.total).toBeGreaterThan(0);
    expect(volunteerForAnomaly(state, world).ok).toBe(false);
    // Saves round-trip as plain JSON.
    expect(JSON.parse(JSON.stringify(state)).ending.report.captain).toBe(state.captain.name);
  });

  it("can't skip the proof or the report", () => {
    const state = atMouth();
    state.location = { kind: "intrepid" };
    expect(reportAnomaly(state).ok).toBe(false);
    expect(volunteerBlockers(state)[0]).toMatch(/Report/);
    expect(anomalyProbeBlockers(state, world)[0]).toMatch(/Fold to the anomaly/);
  });

  it("a captain who has read the dossier sees one thing more", () => {
    const state = atMouth();
    const plain = endingText(state, "return").coda;
    state.clues = [
      { id: "fold-curve", t: 0 },
      { id: "missing-world", t: 0 },
      { id: "signal", t: 0 },
    ];
    expect(endingText(state, "return").coda).not.toBe(plain);
    expect(endingText(state, "return").coda).toMatch(/Covenant/);
  });
});

describe("the emergence zone (AW-200)", () => {
  it("always holds the mouth, and comes with the deep-field array", () => {
    for (const seed of [1, 42, 777, 9001, 31337]) {
      const w = new World(seed);
      const m = deepSites(w).find((s) => s.kind === "anomaly")!;
      const zone = emergenceZone(w)!;
      expect(dist(zone.center, m.pos)).toBeLessThan(zone.r - 1);
    }
    const state = newGame({ seed: 42 });
    expect(emergenceKnown(state)).toBe(false);
    state.ship.upgrades.push("deepFieldArray");
    expect(emergenceKnown(state)).toBe(true);
    // Once the mouth is found, the zone has done its job.
    state.deepKnown = { anomaly: "known" };
    expect(emergenceKnown(state)).toBe(false);
  });

  it("the Helm's note arrives with the order", () => {
    const state = newGame({ seed: 42 });
    state.credits = 500_000;
    state.location = { kind: "intrepid" };
    expect(buyUpgrade(state, "deepFieldArray").ok).toBe(true);
    expect(state.journal.some((e) => e.text.includes("emergence zone"))).toBe(true);
  });
});

describe("the living archive (AW-201)", () => {
  it("asks for three rare specimens, and the xenolab spots rare life from orbit", () => {
    const need = RESEARCH_BY_ID.get("living-archive")!.needs[0]!;
    expect(need.kind === "specimens" && need.count).toBe(3);
    expect(UPGRADES_BY_ID.get("fieldXenolab")!.description).toMatch(/orbit/);
    // Somewhere in the Verge a region holds a rare plant, and the function names it.
    const w = new World(42);
    const found = w.galaxy.systems.some((sys) =>
      w.system(sys.id).bodies.some((b) => Array.from({ length: b.regions }, (_, r) => regionRareSpecies(42, b, r)).some((l) => l.length > 0)),
    );
    expect(found).toBe(true);
  });
});

describe("the Covenant trail (AW-202) and the edge (AW-170)", () => {
  it("the listeners whisper once their errands are done", () => {
    const state = newGame({ seed: 42 });
    expect(covenantWhisper(state)).toBeNull();
    state.errands = { recorder: { status: "done" }, "missing-world": { status: "done" }, listen: { status: "done" } };
    awardClue(state, "fold-curve");
    awardClue(state, "missing-world");
    awardClue(state, "signal");
    expect(state.journal.some((e) => e.text.includes("won't sort"))).toBe(true);
    expect(covenantWhisper(state)).toMatch(/"/);
  });

  it("five clues and a sweep past the last star open the seam", () => {
    const state = newGame({ seed: 42 });
    state.ship.upgrades.push("deepFieldArray");
    const edge = edgeLy(world);
    const far = Math.max(...world.galaxy.systems.map((s) => dist(s.pos, INTREPID_POS)));
    expect(edge).toBeGreaterThan(far);
    state.location = { kind: "deep", pos: { x: INTREPID_POS.x + edge + 0.5, y: INTREPID_POS.y } };
    expect(scanDeep(state, world).ok).toBe(true);
    expect(state.edgeSeenAt).toBeUndefined(); // the Covenant hasn't sent you: it's just dark
    for (const id of ["fold-curve", "missing-world", "signal", "seams", "song-moss"] as const) awardClue(state, id);
    expect(crossEdgeBlockers(state, world)[0]).toMatch(/Sweep/);
    expect(scanDeep(state, world).ok).toBe(true);
    expect(state.edgeSeenAt).toBeDefined();
    const r = crossTheEdge(state, world);
    if (!r.ok) throw new Error(r.reason);
    expect(r.value.id).toBe("awaken");
    expect(endingText(state, "awaken").paragraphs.join(" ")).toMatch(/CRYOSTASIS/);
    expect(endingText(state, "awaken").kicker).toBe("The edge of the Verge");
    expect(trueAwakening(r.value.report)).toBe(false);
  });

  it("all seven clues: the Awaken ending tells the whole truth (AW-339)", () => {
    const state = newGame({ seed: 42 });
    for (const c of CLUES) awardClue(state, c.id);
    expect(state.journal.some((e) => e.text.includes("Nobody has ever brought us seven"))).toBe(true);
    const text = endingText(state, "awaken");
    expect(text.kicker).toBe("The whole truth");
    expect(text.paragraphs.join(" ")).toMatch(/Kepler-186/);
    expect(text.paragraphs.join(" ")).toMatch(/WE SEE YOU HAVE READ THE WHOLE FILE/);
    expect(trueAwakening({ ending: "awaken", clues: CLUES.length })).toBe(true);
    expect(trueAwakening({ ending: "return", clues: CLUES.length })).toBe(false);
  });

  it("the edge is an expedition: 24 ly past the last star, past the usual navigation limit (AW-294)", () => {
    const far = Math.max(...world.galaxy.systems.map((s) => dist(s.pos, INTREPID_POS)));
    expect(edgeLy(world)).toBeCloseTo(far + EDGE_MARGIN_LY, 0);
    // Five blind folds on the starting drive: 8 ly × 60% = 4.8 ly a fold.
    expect(Math.ceil(EDGE_MARGIN_LY / (8 * BLIND_FOLD_RANGE))).toBe(5);
    const out = { x: INTREPID_POS.x + edgeLy(world) + 1, y: INTREPID_POS.y };
    expect(deepPointBlockers(world, out).join(" ")).toMatch(/can't fix a position/);
    const sent = newGame({ seed: 42 });
    sent.awakenFinale = 0;
    expect(deepPointBlockers(world, out, sent)).toEqual([]);
  });
});

describe("playtest follow-ups (AW-203, AW-204)", () => {
  it("a charted anomaly is something to lock onto: the fold isn't blind", () => {
    const state = newGame({ seed: 42 });
    const target = deepId(mouth.pos);
    expect(isBlindFold(state, world, target)).toBe(true);
    const blindPlan = foldPlan(state, world, target);
    state.deepKnown = { anomaly: "faint" };
    expect(isBlindFold(state, world, target)).toBe(true);
    state.deepKnown = { anomaly: "known" };
    expect(isBlindFold(state, world, target)).toBe(false);
    const charted = foldPlan(state, world, target);
    expect(charted.fuel).toBeLessThan(blindPlan.fuel);
    expect(charted.blockers.some((b) => b.includes("blind fold"))).toBe(false);
    // Empty space next door is still blind.
    expect(isBlindFold(state, world, deepId({ x: mouth.pos.x + 2, y: mouth.pos.y }))).toBe(true);
  });

  it("specimens sampled before the counter existed still count, in the report and on load", () => {
    const state = atMouth();
    state.regions = { "a:0": { floraSampled: [1, 2, 3] } as never, "b:1": { floraSampled: [4] } as never };
    delete state.stats.specimens;
    expect(specimensCollected(state)).toBe(4);
    state.ending = { id: "return", t: state.time, report: { specimens: 0 } as never };
    expect(deserialize(serialize(state)).ending!.report.specimens).toBe(4);
    state.stats.specimens = 9;
    expect(specimensCollected(state)).toBe(9);
  });
});
