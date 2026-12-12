/** AW-25: the Covenant's clue trail toward the Awaken ending. */
import { describe, expect, it } from "vitest";
import { CLUES, CLUES_FOR_FINALE } from "../src/data/clues";
import {
  acceptErrand,
  answerCovenant,
  bodySpecies,
  clueCard,
  covenantInvitation,
  covenantLeads,
  covenantPath,
  plicitLeadBoost,
  recorderFolds,
  reputation,
  storyMarks,
  archiveText,
  awakenFinaleReached,
  awardClue,
  clueCount,
  covenantErrands,
  deserialize,
  doErrand,
  dossier,
  errandHere,
  errandTarget,
  fold,
  ghostOrbitAU,
  newGame,
  noticeArrival,
  noticeScan,
  recordFind,
  reportFutureLog,
  serialize,
  World,
  type GameState,
} from "../src/sim";
import { ARCHIVE } from "../src/data/archive";

const SEED = 42;
const world = new World(SEED);

function at(state: GameState, systemId: string): void {
  state.location = { kind: "space", systemId, pos: { x: world.system(systemId).edgeAU, y: 0 }, orbiting: null };
}

describe("the Covenant's dossier", () => {
  it("finds become evidence: folded plicite and song moss", () => {
    const state = newGame({ seed: SEED });
    recordFind(state, "gem", "folded-plicite", "somewhere", "folded plicite");
    recordFind(state, "flora", "song-moss", "somewhere", "song moss");
    expect(clueCount(state)).toBe(2);
    expect(state.awakening).toBe(2);
    expect(dossier(state).filter((d) => d.foundAt !== null).map((d) => d.clue.id)).toEqual(["folded-plicite", "song-moss"]);
  });

  it("older saves turn earlier finds into clues", () => {
    const state = newGame({ seed: SEED });
    state.compendium = { "gem:folded-plicite": { t: state.time, where: "x" } };
    expect(clueCount(deserialize(serialize(state)))).toBe(1);
  });

  it("the Archive turns strange after three clues, and the trail points onward after five", () => {
    const state = newGame({ seed: SEED });
    const entry = ARCHIVE.find((e) => e.strange)!;
    awardClue(state, "folded-plicite");
    awardClue(state, "song-moss");
    expect(archiveText(state, entry)).toBe(entry.text);
    awardClue(state, "seams");
    expect(archiveText(state, entry)).toBe(entry.strange);
    expect(state.futureLog).toBeDefined();
    expect(state.futureLog!.t).toBeGreaterThan(state.time);
    expect(reportFutureLog(state).ok).toBe(true);
    expect(awakenFinaleReached(state)).toBe(false);
    awardClue(state, "signal");
    expect(clueCount(state)).toBe(CLUES_FOR_FINALE);
    expect(awakenFinaleReached(state)).toBe(true);
    expect(awardClue(state, "signal")).toBeNull(); // once each
  });

  it("the Awaken-path perks notice things", () => {
    const state = newGame({ seed: SEED });
    state.captain.perks = [];
    const sci = state.crew!.find((m) => m.station === "science")!;
    sci.perks = ["anomaly-theory"];
    for (let i = 0; i < 40 && clueCount(state) === 0; i++) noticeScan(state, `s${i}.p1`);
    expect(clueCount(state)).toBe(1);
    const comms = state.crew!.find((m) => m.station === "comms")!;
    comms.perks = ["listening-post"];
    for (const s of world.galaxy.systems.filter((x) => !x.charted)) noticeArrival(state, world, s.id);
    expect(clueCount(state)).toBe(2);
  });
});

describe("the Covenant's errands", () => {
  it("the recorder is offered after a first clue (at once for Covenant captains) and wants three different stars (AW-336)", () => {
    const state = newGame({ seed: SEED });
    expect(covenantErrands(state, world).length).toBe(0);
    const insider = newGame({ seed: SEED, clan: "covenant" });
    expect(covenantInvitation(insider, world)?.insider).toBe(true);
    expect(covenantErrands(insider, world).length).toBe(0); // not until the elders hand over the dossier
    expect(answerCovenant(insider, world, true).ok).toBe(true);
    expect(covenantErrands(insider, world).map((o) => o.def.kind)).toEqual(["recorder"]);
    awardClue(state, "song-moss");
    expect(answerCovenant(state, world, true).ok).toBe(true);
    expect(acceptErrand(state, world, "recorder").ok).toBe(true);
    const near = world.galaxy.systems.filter((s) => !s.home).sort((a, b) => Math.hypot(a.pos.x, a.pos.y) - Math.hypot(b.pos.x, b.pos.y));
    const hop = (to: string) => {
      const here = state.location.kind === "space" ? state.location.systemId : null;
      if (here) state.location = { kind: "space", systemId: here, pos: { x: world.system(here).edgeAU * 1.01, y: 0 }, orbiting: null };
      state.ship.fuel = 60;
      state.ship.cargo = {};
      state.foldReadyAt = 0;
      expect(fold(state, world, to).ok).toBe(true);
    };
    const credits = state.credits;
    // Back and forth to one star is one reading, however many folds it takes.
    for (let i = 0; i < 2; i++) {
      hop(near[0]!.id);
      hop("intrepid");
    }
    expect(recorderFolds(state)).toBe(1);
    expect(state.errands?.recorder?.status).toBe("active");
    hop(near[1]!.id);
    hop("intrepid");
    hop(near[2]!.id);
    expect(recorderFolds(state)).toBe(3);
    hop("intrepid");
    expect(state.errands?.recorder?.status).toBe("done");
    expect(state.credits).toBeGreaterThan(credits);
    expect(clueCount(state)).toBe(2);
    // The card says what was found, what the Covenant thinks, and the pay (AW-335).
    const card = clueCard(state, world, "fold-curve")!;
    expect(card.kicker).toContain("clue 2 of");
    expect(card.text).toContain("three different stars");
    expect(card.next).toContain("1,000 cr");
  });

  it("a recorder from an older save keeps up to two of its folds, so the last reading needs a new star", () => {
    const state = newGame({ seed: SEED });
    state.errands = { recorder: { status: "active", foldsAtStart: state.stats.folds } };
    state.stats.folds += 5;
    expect(recorderFolds(state)).toBe(2);
  });

  it("the invitation: yes earns their trust and costs some with the Lyceum; no is for good (AW-337)", () => {
    const yes = newGame({ seed: SEED });
    expect(covenantInvitation(yes, world)).toBeNull(); // nothing to offer yet
    awardClue(yes, "song-moss");
    const invite = covenantInvitation(yes, world)!;
    expect(invite.insider).toBe(false);
    const lyceum = reputation(yes, "lyceum");
    expect(answerCovenant(yes, world, true).ok).toBe(true);
    expect(reputation(yes, "covenant")).toBeGreaterThan(10);
    expect(reputation(yes, "lyceum")).toBeLessThan(lyceum);
    expect(covenantInvitation(yes, world)).toBeNull();

    const no = newGame({ seed: SEED });
    awardClue(no, "song-moss");
    const lyc = reputation(no, "lyceum");
    expect(answerCovenant(no, world, false).ok).toBe(true);
    expect(covenantPath(no)).toBe("declined");
    expect(reputation(no, "covenant")).toBeLessThan(-20);
    expect(reputation(no, "lyceum")).toBeGreaterThan(lyc);
    expect(covenantErrands(no, world)).toEqual([]);
    expect(covenantInvitation(no, world)).toBeNull();
    expect(answerCovenant(no, world, true).ok).toBe(false); // they won't ask again
    expect(awardClue(no, "folded-plicite")).toBeNull();
    expect(clueCount(no)).toBe(1);
    // A Covenant captain isn't asked.
    expect(answerCovenant(newGame({ seed: SEED, clan: "covenant" }), world, false).ok).toBe(false);
  });

  it("a Covenant captain gets leads for the song moss and the folded plicite (AW-338)", () => {
    const state = newGame({ seed: SEED, clan: "covenant" });
    expect(covenantLeads(state, world)).toEqual([]);
    answerCovenant(state, world, true);
    const leads = covenantLeads(state, world);
    expect(leads.map((l) => l.clue).sort()).toEqual(["folded-plicite", "song-moss"]);
    const moss = leads.find((l) => l.clue === "song-moss")!;
    expect(bodySpecies(SEED, world.body(moss.bodyId).body)).toContain("song moss");
    const plicite = leads.find((l) => l.clue === "folded-plicite")!;
    expect(plicitLeadBoost(state, world, plicite.bodyId)).toBeGreaterThan(1);
    expect(storyMarks(state, world).get(moss.systemId)?.some((m) => m.path === "covenant")).toBe(true);
    // Found, the lead goes quiet; other captains never get them.
    awardClue(state, "song-moss");
    expect(covenantLeads(state, world).map((l) => l.clue)).toEqual(["folded-plicite"]);
    const other = newGame({ seed: SEED });
    awardClue(other, "seams");
    answerCovenant(other, world, true);
    expect(covenantLeads(other, world)).toEqual([]);
  });

  it("errands in a system: go there and do the task", () => {
    const state = newGame({ seed: SEED });
    awardClue(state, "song-moss");
    awardClue(state, "folded-plicite");
    answerCovenant(state, world, true);
    state.location = { kind: "intrepid" };
    expect(acceptErrand(state, world, "missing-world").ok).toBe(true);
    expect(acceptErrand(state, world, "listen").ok).toBe(true);
    const target = errandTarget(state, world, "missing-world")!;
    expect(errandHere(state, world)).toBeNull();
    at(state, target);
    expect(errandHere(state, world)?.def.kind).toBe("missing-world");
    const t0 = state.time;
    expect(doErrand(state, world).ok).toBe(true);
    expect(state.time).toBeGreaterThan(t0);
    expect(clueCount(state)).toBe(3);
    expect(ghostOrbitAU(world, target)).toBeGreaterThan(0);
    at(state, errandTarget(state, world, "listen")!);
    expect(doErrand(state, world).ok).toBe(true);
    expect(clueCount(state)).toBe(4);
  });

  it("song moss grows somewhere in every new galaxy (world generation 9)", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const w = new World(seed);
      const found = w.galaxy.systems.some((sys) => w.system(sys.id).bodies.some((b) => b.life && b.regions > 0 && bodySpecies(seed, b).includes("song moss")));
      expect(found, `seed ${seed}`).toBe(true);
    }
  });

  it("every clue has a way to be found", () => {
    expect(CLUES.length).toBeGreaterThanOrEqual(CLUES_FOR_FINALE + 2);
  });
});
