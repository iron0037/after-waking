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
  berthedHere,
  buyHull,
  commandShip,
  hasRealGuns,
  helmWatches,
  HUNT_MAX_DAYS,
  land,
  pirateScenario,
  buyOutpostGear,
  currentOutpost,
  denRecruits,
  hireRecruit,
  outpostGear,
  outpostGearBlockers,
  repairAtDen,
  sellAtOutpost,
  yardUpgrades,
  type GameState,
} from "../src/sim";

const SEED = 42;
const world = new World(SEED);
const charted = world.galaxy.systems.find((s) => s.charted && !s.home && !helmWatches(world, s.id))!;
const patrolled = world.galaxy.systems.find((s) => s.home)!;
const FIGHT = { helm: "close", guns: "hull", engineering: "guns", comms: "quiet" } as const;

/** In a charted system's lanes, in a Corsair (real guns). */
function hunter(): GameState {
  const s = newGame({ seed: SEED });
  s.ship.hull = "corsair";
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
  it("needs real guns (not the freighter's cutting beam), and lanes Helm doesn't patrol", () => {
    const stock = newGame({ seed: SEED });
    stock.location = { kind: "space", systemId: charted.id, pos: { x: 3, y: 0 }, orbiting: null };
    expect(hasRealGuns(stock)).toBe(false);
    expect(huntBlockers(stock, world)[0]).toMatch(/real guns/);
    stock.ship.upgrades.push("laserBattery");
    expect(huntBlockers(stock, world)).toEqual([]);
    const home = hunter();
    home.location = { kind: "space", systemId: patrolled.id, pos: { x: 3, y: 0 }, orbiting: null };
    expect(huntBlockers(home, world)[0]).toMatch(/Helm patrols/);
    expect(huntBlockers(hunter(), world)).toEqual([]);
  });

  it("a watch takes days, up to a week", () => {
    const s = hunter();
    const t = s.time;
    expect(huntMerchants(s, world).ok).toBe(true);
    const days = (s.time - t) / DAY;
    expect(days).toBeGreaterThanOrEqual(1);
    expect(days).toBeLessThanOrEqual(HUNT_MAX_DAYS);
    if (!s.encounter) expect(days).toBe(HUNT_MAX_DAYS);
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

describe("ships berthed at a den (AW-297)", () => {
  it("a Corsair bought at a den waits there; the old ship stays in her place; an outlaw finds every ship at a den", () => {
    const s = pirateScenario()!;
    const w = new World(s.seed, s.worldGen);
    const region = Number(/region (\d+)/.exec(s.journal.at(-1)!.text)![1]) - 1;
    expect(land(s, w, region).ok).toBe(true);
    const bought = buyHull(s, "corsair");
    if (!bought.ok) throw new Error(bought.reason);
    expect(s.berthed![0]!.berth).toBeDefined();
    expect(berthedHere(s, s.berthed![0]!)).toBe(true);
    const freighter = s.ship.name;
    const swapped = commandShip(s, 0);
    if (!swapped.ok) throw new Error(swapped.reason);
    expect(s.ship.hull).toBe("corsair");
    expect(s.berthed![0]!.name).toBe(freighter);
    expect(s.berthed![0]!.berth).toBeDefined(); // the freighter waits at the den
    // A ship left at the Intrepid isn't here, unless you're an outlaw.
    s.berthed!.push({ name: "Spare", hull: "scout", upgrades: [], fuel: 10, cargo: {} });
    const spare = s.berthed!.at(-1)!;
    expect(berthedHere(s, spare)).toBe(false);
    s.reputation = { ...(s.reputation ?? {}), helm: -60 };
    expect(berthedHere(s, spare)).toBe(true);
  });
});

describe("a den as an outlaw's home port (AW-297)", () => {
  function atDen(): { s: GameState; w: World } {
    const s = pirateScenario()!;
    const w = new World(s.seed, s.worldGen);
    const region = Number(/region (\d+)/.exec(s.journal.at(-1)!.text)![1]) - 1;
    expect(land(s, w, region).ok).toBe(true);
    s.reputation = { ...(s.reputation ?? {}), helm: -60, midshipmen: -60 };
    return { s, w };
  }

  it("the fence buys the hold, for less than the Intrepid", () => {
    const { s, w } = atDen();
    s.ship.cargo = { copper: 10 };
    const credits = s.credits;
    const r = sellAtOutpost(s, w, "copper");
    if (!r.ok) throw new Error(r.reason);
    expect(s.credits).toBeGreaterThan(credits);
    expect(s.ship.cargo.copper ?? 0).toBe(0);
  });

  it("the black market sells gear whose makers won't deal with you, and the dens' own heavy guns", () => {
    const { s, w } = atDen();
    const o = currentOutpost(s, w)!;
    const stock = outpostGear(s, o).map((u) => u.id);
    expect(stock).toContain("laserBattery"); // a Midshipmen battery, though they're hostile
    expect(stock).toContain("ripperBattery");
    expect(stock).not.toContain("probeBay");
    expect(outpostGearBlockers(s, w, "laserBattery")).toEqual([]);
    expect(buyOutpostGear(s, w, "laserBattery").ok).toBe(true);
    expect(yardUpgrades(s).some((u) => u.id === "ripperBattery")).toBe(false); // never at the Intrepid
  });

  it("patches battle damage, and signs on crew", () => {
    const { s, w } = atDen();
    s.ship.damage = { hull: 30, drives: 20, weapons: 0, sensors: 0 };
    expect(repairAtDen(s, w).ok).toBe(true);
    expect(s.ship.damage).toBeUndefined();
    const o = currentOutpost(s, w)!;
    const r = denRecruits(s, o)[0]!;
    s.credits = 1_000_000;
    const hired = hireRecruit(s, r.id, w);
    if (!hired.ok) throw new Error(hired.reason);
    expect(denRecruits(s, o).some((x) => x.id === r.id)).toBe(false);
  });
});

describe("surrender on terms (AW-307)", () => {
  it("harsher terms ask more and are taken less often; a stronger ship gets more of both", async () => {
    const { surrenderQuotes } = await import("../src/sim");
    const s = hunter();
    findMerchant(s);
    const [gen, typ, harsh] = surrenderQuotes(s);
    expect(gen!.share).toBeLessThan(typ!.share);
    expect(typ!.share).toBeLessThan(harsh!.share);
    expect(gen!.accept).toBeGreaterThan(harsh!.accept);
    const weak = structuredClone(s);
    weak.ship.hull = "freighter";
    const weakTyp = surrenderQuotes(weak)[1]!;
    expect(weakTyp.share).toBeLessThan(typ!.share);
    expect(weakTyp.accept).toBeLessThan(typ!.accept);
  });

  it("accepted terms hand over a share with no fight; refused terms start the battle at medium range", async () => {
    const { demandSurrender, surrenderQuotes } = await import("../src/sim");
    let accepted = 0;
    let refused = 0;
    for (let k = 0; k < 20; k++) {
      const s = hunter();
      s.rngState = 500 + k * 7919;
      findMerchant(s);
      const q = surrenderQuotes(s)[1]!;
      expect(demandSurrender(s, "typical").ok).toBe(true);
      if (s.encounter?.stage === "prize") {
        accepted++;
        expect(s.encounter.terms).toBe("typical");
        const handed = Object.values(s.encounter.prize!.loot).reduce((a, b) => a + (b ?? 0), 0);
        expect(handed).toBeGreaterThan(0);
        const hull = s.ship.damage;
        expect(claimPrize(s, "plunder").ok).toBe(true);
        expect(s.encounter).toBeUndefined();
        expect(s.ship.damage).toEqual(hull);
        expect(s.stats.merchantsTaken).toBe(1);
      } else {
        refused++;
        expect(s.encounter?.stage).toBe("battle");
        expect(s.encounter?.range).toBe(1);
      }
      expect(q.share).toBeGreaterThan(0);
    }
    expect(accepted).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(0);
  });
});
