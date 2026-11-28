/** AW-297 phase 1: hunting merchants, the law finding out, outlaws, the Exchange's enforcers, and the way back. */
import { describe, expect, it } from "vitest";
import {
  advanceTime,
  answerContact,
  answerHail,
  callDenTow,
  callForRescue,
  claimPrize,
  combatTurn,
  dockFromStandOff,
  enforcerChance,
  fold,
  huntBlockers,
  huntMerchants,
  isOutlaw,
  maybeInterdict,
  newGame,
  offIntrepid,
  outposts,
  pardonFine,
  payLoan,
  payPardon,
  reputation,
  turnYourselfIn,
  World,
  DAY,
  REPORT_REP,
  LANE_QUIET_DAYS,
  type GameState,
} from "../src/sim";

const SEED = 42;
const world = new World(SEED);
const charted = world.galaxy.systems.find((s) => s.charted && !s.home)!;
const FIGHT = { helm: "close", guns: "hull", engineering: "guns", comms: "quiet" } as const;

/** In a charted system's lanes, well armed. */
function hunter(): GameState {
  const s = newGame({ seed: SEED });
  s.location = { kind: "space", systemId: charted.id, pos: { x: 3, y: 0 }, orbiting: null };
  return s;
}

/** Hunt until a merchant turns up (the lanes are busy at a charted star). */
function findMerchant(s: GameState): void {
  for (let i = 0; i < 40 && !s.encounter; i++) expect(huntMerchants(s, world).ok).toBe(true);
  expect(s.encounter?.kind).toBe("merchant");
}

function outlaw(): GameState {
  const s = hunter();
  s.reputation = { ...(s.reputation ?? {}), helm: -60 };
  expect(isOutlaw(s)).toBe(true);
  return s;
}

describe("hunting merchants (AW-297)", () => {
  it("needs guns and a system with traffic", () => {
    const s = newGame({ seed: SEED });
    expect(huntBlockers(s, world)[0]).toMatch(/Fold into a system/);
    expect(huntBlockers(hunter(), world)).toEqual([]);
  });

  it("a clean takedown fills the hold; under Helm's eye it's reported", () => {
    const s = hunter();
    findMerchant(s);
    const e = s.encounter!;
    e.witnessed = true;
    const helmBefore = reputation(s, "helm");
    expect(answerContact(s, "engage").ok).toBe(true);
    e.enemy.hull = 1;
    const turn = combatTurn(s, FIGHT);
    if (!turn.ok) throw new Error(turn.reason);
    for (let i = 0; i < 20 && s.encounter?.stage === "battle"; i++) combatTurn(s, FIGHT);
    expect(s.encounter?.stage).toBe("prize");
    const held = Object.values(s.ship.cargo).reduce((a, b) => a + (b ?? 0), 0);
    const r = claimPrize(s, "plunder");
    if (!r.ok) throw new Error(r.reason);
    expect(r.value.outcome).toBe("plundered");
    expect(Object.values(s.ship.cargo).reduce((a, b) => a + (b ?? 0), 0)).toBeGreaterThan(held);
    expect(reputation(s, "helm")).toBeLessThanOrEqual(helmBefore + REPORT_REP.helm + 1);
    expect(s.piracy?.reported).toBe(1);
  });

  it("letting it pass costs nothing; breaking off is reported", () => {
    const pass = hunter();
    findMerchant(pass);
    expect(answerContact(pass, "pass").ok).toBe(true);
    expect(pass.piracy).toBeUndefined();
    const s = hunter();
    findMerchant(s);
    expect(answerContact(s, "engage").ok).toBe(true);
    const r = combatTurn(s, { ...FIGHT, comms: "strike" });
    if (!r.ok) throw new Error(r.reason);
    expect(r.value.result?.outcome).toBe("broke off");
    expect(s.piracy?.reported).toBe(1);
  });

  it("after an attack, merchants keep out of that system's lanes for a while", () => {
    const s = hunter();
    findMerchant(s);
    expect(answerContact(s, "engage").ok).toBe(true);
    expect(huntBlockers(s, world)).not.toEqual([]); // in battle
    combatTurn(s, { ...FIGHT, comms: "strike" });
    expect(huntBlockers(s, world)[0]).toMatch(/steering clear/);
    advanceTime(s, (LANE_QUIET_DAYS + 1) * DAY);
    expect(huntBlockers(s, world)).toEqual([]);
  });
});

describe("outlaws (AW-297)", () => {
  it("can't dock: they stand off, pay down the note over the comm, and can buy their name back", () => {
    const s = outlaw();
    s.location = { kind: "space", systemId: "s0", pos: { x: 40, y: 0 }, orbiting: null };
    s.foldReadyAt = 0;
    s.interdictionClear = "s0"; // this departure's roll is spent: no enforcer or raider waiting
    const r = fold(s, world, "intrepid");
    if (!r.ok) throw new Error(r.reason);
    expect(offIntrepid(s)).toBe(true);
    s.credits = 100_000;
    const balance = s.loan.balance;
    expect(payLoan(s, 1_000).ok).toBe(true);
    expect(s.loan.balance).toBe(balance - 1_000);
    expect(dockFromStandOff(s, world).ok).toBe(false);
    const fine = pardonFine(s);
    expect(payPardon(s).ok).toBe(true);
    expect(s.credits).toBe(100_000 - 1_000 - fine);
    expect(isOutlaw(s)).toBe(false);
    expect(dockFromStandOff(s, world).ok).toBe(true);
    expect(s.location.kind).toBe("intrepid");
  });

  it("the note keeps growing unpaid, and the Exchange's enforcers come to collect", () => {
    const s = outlaw();
    s.credits = 1_000_000;
    const before = s.loan.balance;
    advanceTime(s, 130 * DAY);
    expect(s.credits).toBe(1_000_000); // nothing debited
    expect(s.loan.balance).toBeGreaterThan(before);
    expect(s.piracy?.unpaid).toBeGreaterThanOrEqual(1);
    expect(enforcerChance(s)).toBeGreaterThan(0);
    let met = false;
    for (let i = 0; i < 60 && !met; i++) {
      s.interdictionClear = undefined;
      s.encounter = undefined;
      met = maybeInterdict(s, world, charted.id) !== null && (s as GameState).encounter?.kind === "enforcer";
    }
    expect(met).toBe(true);
    const owed = s.encounter!.demand;
    const note = s.loan.balance;
    const r = answerHail(s, "pay");
    if (!r.ok) throw new Error(r.reason);
    expect(s.loan.balance).toBe(note - owed);
    expect(s.piracy?.unpaid).toBe(0);
  });

  it("stranded, the Exchange won't come, but a den will tow them; or they can turn themselves in", () => {
    const den = outposts(world).find((o) => o.clan === "freebooters");
    const s = outlaw();
    s.ship.fuel = 0;
    expect(callForRescue(s, world).ok).toBe(false);
    if (den) {
      s.reputation = { ...(s.reputation ?? {}), freebooters: 30 };
      const towed = callDenTow(s, world);
      if (!towed.ok) throw new Error(towed.reason);
      expect(s.location.kind).toBe("surface");
      expect(s.ship.fuel).toBeGreaterThan(0);
    }
    const t = outlaw();
    const note = t.loan.balance;
    const r = turnYourselfIn(t, world);
    if (!r.ok) throw new Error(r.reason);
    expect(t.location.kind).toBe("intrepid");
    expect(isOutlaw(t)).toBe(false);
    expect(t.loan.balance).toBeGreaterThanOrEqual(note + r.value.fine);
  });
});
