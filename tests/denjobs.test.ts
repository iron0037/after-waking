/** AW-297 phase 2: a den's job board (raids, a named convoy, smuggling) and outposts that won't have you. */
import { describe, expect, it } from "vitest";
import {
  acceptContract,
  advanceTime,
  answerContact,
  autoStep,
  claimPrize,
  completeContract,
  contractProgress,
  currentOutpost,
  DAY,
  huntMerchants,
  land,
  landingBlockers,
  outposts,
  pirateScenario,
  prizeJob,
  raidJob,
  Rng,
  smuggleJob,
  smugglersArrive,
  World,
  type Contract,
  type GameState,
} from "../src/sim";

/** Landed at the den in the pirate scenario, in a Corsair. */
function atDen(): { s: GameState; w: World } {
  const s = pirateScenario()!;
  const w = new World(s.seed, s.worldGen);
  const region = Number(/region (\d+)/.exec(s.journal.at(-1)!.text)![1]) - 1;
  expect(land(s, w, region).ok).toBe(true);
  s.ship.hull = "corsair";
  s.credits = 500_000;
  return { s, w };
}

function post(s: GameState, job: Contract | null): Contract {
  if (!job) throw new Error("no job");
  s.contracts = [...(s.contracts ?? []), job];
  const r = acceptContract(s, job.id);
  if (!r.ok) throw new Error(r.reason);
  return job;
}

describe("a den's jobs (AW-297)", () => {
  it("a den's board posts its own kind of work", () => {
    const { s, w } = atDen();
    const den = currentOutpost(s, w)!;
    const kinds = new Set<string>();
    const rng = new Rng(7);
    for (let i = 0; i < 40; i++) {
      kinds.add(raidJob(den, rng, i).kind);
      kinds.add(prizeJob(s, w, den, rng, i)?.kind ?? "none");
      kinds.add(smuggleJob(s, w, den, rng, i, false)?.kind ?? "none");
    }
    expect([...kinds].filter((k) => k !== "none").sort()).toEqual(["prize", "raid", "smuggle"]);
  });

  it("a raid counts the merchants taken after signing", () => {
    const { s, w } = atDen();
    const c = post(s, raidJob(currentOutpost(s, w)!, new Rng(1), 99));
    expect(contractProgress(s, c).have).toBe(0);
    s.stats.merchantsTaken = (s.stats.merchantsTaken ?? 0) + (c.count ?? 1);
    expect(contractProgress(s, c).ready).toBe(true);
    expect(completeContract(s, c.id).ok).toBe(true);
  });

  it("the convoy turns up in its window, and taking it completes the job", () => {
    const { s, w } = atDen();
    const den = currentOutpost(s, w)!;
    const c = post(s, prizeJob(s, w, den, new Rng(3), 98));
    // Into the window, waiting in the convoy's system.
    advanceTime(s, ((c.windowFromDays ?? 0) + 1) * DAY);
    const back = s.location;
    s.location = { kind: "space", systemId: c.prizeSystemId!, pos: { x: 3, y: 0 }, orbiting: null };
    for (let i = 0; i < 4 && !s.encounter; i++) huntMerchants(s, w);
    expect(s.encounter?.prizeContractId).toBe(c.id);
    expect(answerContact(s, "engage").ok).toBe(true);
    s.encounter!.enemy.hull = 1;
    for (let t = 0; t < 30 && s.encounter?.stage === "battle"; t++) autoStep(s, "fight");
    expect(s.encounter?.stage).toBe("prize");
    expect(claimPrize(s, "plunder").ok).toBe(true);
    expect(contractProgress(s, c).ready).toBe(true);
    s.location = back;
    expect(completeContract(s, c.id).ok).toBe(true);
  });

  it("smuggled crates take hold space, and the inspectors either wave you through or seize them", () => {
    const { s, w } = atDen();
    const den = currentOutpost(s, w)!;
    let through = 0;
    let caught = 0;
    for (let k = 0; k < 30; k++) {
      const t = structuredClone(s);
      t.rngState = 1000 + k * 7919;
      const c = post(t, smuggleJob(t, w, den, new Rng(k), 97, false));
      const place = c.turnInAt ?? "intrepid";
      smugglersArrive(t, w, place);
      if (c.status === "failed") caught++;
      else if (c.smuggledIn) through++;
    }
    expect(through).toBeGreaterThan(0);
    expect(caught).toBeGreaterThan(0);
  });
});

describe("barred outposts (AW-297)", () => {
  it("a clan that's turned hostile won't let you land at its outpost", () => {
    const { s, w } = atDen();
    const o = outposts(w).find((x) => x.clan !== "freebooters")!;
    s.location = { kind: "space", systemId: o.systemId, pos: { x: 0, y: 0 }, orbiting: o.bodyId };
    if (!s.scannedBodies.includes(o.bodyId)) s.scannedBodies.push(o.bodyId);
    expect(landingBlockers(s, w, o.region).join(" ")).not.toMatch(/won't clear you to land/);
    s.reputation = { ...(s.reputation ?? {}), [o.clan]: -60 };
    expect(landingBlockers(s, w, o.region).join(" ")).toMatch(/won't clear you to land/);
  });
});

describe("breakouts (AW-297)", () => {
  it("over the station's world, beat its cutter to spring them; they wait at a den, and Helm knows", async () => {
    const { breakoutJob, breakoutHere, startBreakout, combatTurn, denRecruits, reputation, newGame } = await import("../src/sim");
    // Seed 16 has a den within 15 ly of a Helm patrol station.
    const SEED = 16;
    const w = new World(SEED);
    const s = newGame({ seed: SEED });
    const den = outposts(w).find((o) => o.clan === "freebooters")!;
    s.location = { kind: "surface", systemId: den.systemId, bodyId: den.bodyId, region: den.region, rover: null, ship: { ...den.pad }, globalCoords: true };
    s.reputation = { ...(s.reputation ?? {}), freebooters: 55 };
    s.ship.hull = "corsair";
    let job: Contract | null = null;
    for (let i = 0; i < 20 && !job; i++) job = breakoutJob(s, w, den, new Rng(i), 300 + i);
    if (!job) throw new Error("seed 16's den should know a Helm station within 15 ly");
    const c = post(s, job);
    const st = outposts(w).find((x) => x.id === c.stationId)!;
    expect(breakoutHere(s, w)).toBeUndefined();
    s.location = { kind: "space", systemId: st.systemId, pos: { x: 0, y: 0 }, orbiting: st.bodyId };
    expect(breakoutHere(s, w)?.id).toBe(c.id);
    expect(startBreakout(s, w).ok).toBe(true);
    expect(s.encounter?.kind).toBe("patrol");
    s.encounter!.enemy.hull = 1;
    for (let t = 0; t < 20 && s.encounter; t++) combatTurn(s, { helm: "hold", guns: "hull", engineering: "guns", comms: "quiet" });
    expect(s.encounter).toBeUndefined();
    expect(contractProgress(s, c).ready).toBe(true);
    expect(reputation(s, "helm")).toBeLessThanOrEqual(-30);
    expect(denRecruits(s, den).some((r) => r.id.startsWith(`freed-${c.id}`))).toBe(true);
  });
});

describe("a den's board (AW-305)", () => {
  it("doesn't post a raid while you hold one from it", async () => {
    const { refreshOutpostBoard } = await import("../src/sim");
    const { s, w } = atDen();
    const den = currentOutpost(s, w)!;
    post(s, raidJob(den, new Rng(1), 777));
    for (let k = 0; k < 6; k++) {
      s.outpostBoardAt = {};
      s.time += 70 * DAY;
      refreshOutpostBoard(s, w, den);
      expect(s.contracts!.filter((c) => c.status === "offered" && c.postedAt === den.id && c.kind === "raid")).toEqual([]);
    }
  });
});

describe("a den's black market (AW-306)", () => {
  it("sells the whole hold at the fence's rate, keeping what a delivery contract needs", async () => {
    const { sellHoldAtOutpost, sellPrice, FENCE_RATE } = await import("../src/sim");
    const { s, w } = atDen();
    s.ship.cargo = { copper: 10, platinum: 4 };
    s.contracts = [...(s.contracts ?? []), { id: "d1", clan: "exchange", kind: "deliver", title: "", text: "", commodity: "platinum", tonnes: 3, reward: 1, durationDays: 30, deadline: null, status: "active" } as Contract];
    const before = s.credits;
    const expectCopper = 10 * sellPrice(s.market, "copper") * FENCE_RATE;
    const r = sellHoldAtOutpost(s, w);
    expect(r.ok).toBe(true);
    expect(s.ship.cargo.copper ?? 0).toBeLessThan(0.05);
    expect(s.ship.cargo.platinum).toBeCloseTo(3);
    expect(s.credits).toBeGreaterThan(before + expectCopper * 0.5);
    expect(sellHoldAtOutpost(s, w).ok).toBe(false);
  });
});

describe("the fence's specimens (AW-308)", () => {
  it("pays 60% of the Lyceum's price with no first-specimen bonus, and catalogs the species", async () => {
    const { fenceSpecimens, specimenUnitPrice, FENCE_SPECIMEN_RATE } = await import("../src/sim");
    const { s, w } = atDen();
    const key = "s0.p1|Glassreed";
    s.ship.specimens = { [key]: 3 };
    const before = s.stats.earned;
    const expected = Math.round(3 * specimenUnitPrice(s, key) * FENCE_SPECIMEN_RATE);
    const r = fenceSpecimens(s, w);
    expect(r.ok).toBe(true);
    expect(s.stats.earned - before).toBe(expected);
    expect(s.catalogedSpecies).toContain("Glassreed");
    expect(s.ship.specimens[key]).toBeUndefined();
    expect(fenceSpecimens(s, w).ok).toBe(false);
  });
});
