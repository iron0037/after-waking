/** Fixes and features from the third playtest (2026-10-22). */
import { describe, expect, it } from "vitest";
import {
  acceptContract,
  DAY,
  DOCKING_MINUTES,
  effectiveStats,
  fold,
  flyTo,
  knownDeposits,
  knowledge,
  land,
  landingAccess,
  loanOutlook,
  newGame,
  regionRecap,
  sellAll,
  shipStats,
  systemMinerals,
  wait,
  World,
} from "../src/sim";
import { BASE_STATS } from "../src/data/ship";
import { exploredFraction } from "../src/sim/surface";

describe("folding", () => {
  it("is instant, and the rover's cells are full afterwards", () => {
    const world = new World(42);
    const state = newGame({ seed: 42 });
    state.ship.roverEnergy = 5;
    const t0 = state.time;
    expect(fold(state, world, "s0").ok).toBe(true);
    expect(state.time).toBe(t0);
    expect(state.ship.roverEnergy).toBe(shipStats(state.ship).roverEnergy);

    expect(wait(state, state.foldReadyAt - state.time).ok).toBe(true);
    const t1 = state.time;
    expect(fold(state, world, "intrepid").ok).toBe(true);
    expect(state.time - t1).toBe(DOCKING_MINUTES); // docking, not the fold
  });
});

describe("landing", () => {
  it("sweeps the ground around the ship before the rover rolls out", () => {
    const world = new World(42);
    const state = newGame({ seed: 42 });
    expect(fold(state, world, "s0").ok).toBe(true);
    const body = world.system("s0").bodies.find((b) => b.easy && landingAccess(b, BASE_STATS.ratings).ok)!;
    expect(flyTo(state, world, { bodyId: body.id }).ok).toBe(true);
    expect(land(state, world, 0).ok).toBe(true);
    expect(exploredFraction(knowledge(state, body.id, 0))).toBeGreaterThan(0);
  });
});

describe("selling the hold", () => {
  it("keeps back what an active delivery contract needs", () => {
    const state = newGame({ seed: 42 });
    const c = state.contracts.find((x) => x.kind === "deliver")!;
    expect(acceptContract(state, c.id).ok).toBe(true);
    const commodity = c.commodity!;
    state.ship.cargo[commodity] = (c.tonnes ?? 0) + 10;
    const r = sellAll(state);
    expect(r.ok).toBe(true);
    expect(state.ship.cargo[commodity]).toBeCloseTo(c.tonnes ?? 0, 5);
    // Only contract cargo left: nothing to sell.
    expect(sellAll(state).ok).toBe(false);
  });
});

describe("loan outlook", () => {
  it("projects the payoff the auto-debit actually reaches", () => {
    const state = newGame({ seed: 42 });
    const outlook = loanOutlook(state.loan);
    expect(outlook.installments).toBeGreaterThan(15);
    expect(outlook.installments).toBeLessThan(30);
    expect(outlook.nextInterest).toBeGreaterThan(0);
    state.credits = 10_000_000;
    wait(state, outlook.payoffAt - state.time + DAY);
    expect(state.loan.balance).toBe(0);
    expect(state.stats.loanPaid).toBe(48_000 + outlook.totalInterest);
  });
});

describe("known deposits from orbit", () => {
  it("lists discovered, untapped deposits by region", () => {
    const world = new World(42);
    const state = newGame({ seed: 42 });
    const body = world.system("s0").bodies.find((b) => b.regions > 2)!;
    const d = world.region(body.id, 2).deposits[0]!;
    knowledge(state, body.id, 2).discovered.push(d.id);
    const known = knownDeposits(state, world, body.id);
    expect(known).toHaveLength(1);
    expect(known[0]).toMatchObject({ region: 2, key: `2:${d.id}`, commodity: d.commodity });
    // AW-280: the size stays unknown from orbit until the seam is prospected.
    expect(known[0]?.remainingT).toBeNull();
    knowledge(state, body.id, 2).visits = 1;
    const recap = regionRecap(state, world, body.id, 2);
    expect(recap?.reachableTonnes).toBe(0);
    expect(recap?.unmeasured).toBe(d.depthM <= effectiveStats(state).drillMaxDepthM ? 1 : 0);
    const found = systemMinerals(state, world, "s0").find((m) => m.commodity === d.commodity)?.found;
    expect(found).toMatchObject({ count: 1, tonnes: 0, unmeasured: 1 });
    knowledge(state, body.id, 2).prospected.push(d.id);
    expect(knownDeposits(state, world, body.id)[0]?.remainingT).toBeCloseTo(d.tonnes);
    knowledge(state, body.id, 2).extracted[d.id] = d.tonnes;
    expect(knownDeposits(state, world, body.id)).toHaveLength(0);
  });
});

describe("stranded without fuel (playtest 4)", () => {
  it("a distress call brings enough fuel to get home, billed to the note", async () => {
    const { callForRescue, fold: foldTo, fuelToGetHome, rescueQuote } = await import("../src/sim");
    const world = new World(42);
    const state = newGame({ seed: 42 });
    expect(foldTo(state, world, "s0").ok).toBe(true);
    expect(rescueQuote(state, world)).toBeNull(); // plenty of fuel
    state.ship.fuel = 0.5;
    // Broke, so no outpost can sell fuel: the Intrepid is the only haven (gen-10 outposts sit within reach, AW-357).
    state.credits = 0;
    state.helm = { streak: 0, assists: [], rescueCovered: true }; // Helm's free first rescue is used up
    const quote = rescueQuote(state, world)!;
    expect(quote.fuel).toBeGreaterThan(0);
    const balance = state.loan.balance;
    const t0 = state.time;
    expect(callForRescue(state, world).ok).toBe(true);
    expect(state.ship.fuel).toBeGreaterThanOrEqual(fuelToGetHome(state, world));
    expect(state.loan.balance).toBe(balance + quote.cost);
    expect(state.time - t0).toBe(quote.days * DAY);
    expect(rescueQuote(state, world)).toBeNull();
  });

  it("restarts the installment schedule on a note that was paid off", async () => {
    const { callForRescue, fold: foldTo } = await import("../src/sim");
    const world = new World(42);
    const state = newGame({ seed: 42 });
    state.loan.balance = 0;
    state.loan.nextDue = 0; // long past
    expect(foldTo(state, world, "s0").ok).toBe(true);
    state.ship.fuel = 0;
    state.credits = 0;
    state.helm = { streak: 0, assists: [], rescueCovered: true };
    expect(callForRescue(state, world).ok).toBe(true);
    expect(state.loan.missed).toBe(0);
    expect(state.loan.nextDue).toBeGreaterThan(state.time);
  });
});
