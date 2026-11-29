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
