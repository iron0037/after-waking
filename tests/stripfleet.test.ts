/** AW-315 (docs/aliens.md phase 3): the strip-fleet, crippling defeats, tribute and respect, the hunt, and Shattered Dreams. */
import { describe, expect, it } from "vitest";
import {
  advanceTime,
  alienPlace,
  answerHail,
  combatTurn,
  DEFAULT_PEOPLE,
  DEFAULT_UNIVERSE,
  endingText,
  foldLoudness,
  huntOn,
  huntOnFold,
  INTREPID_POS,
  newGame,
  offerTribute,
  RESPECT_TO_PACIFY,
  shatteredDreams,
  stripCripple,
  stripOnArrival,
  stripOnDocked,
  stripPlace,
  stripStanding,
  stripState,
  stripStubborn,
  tickHunt,
  TRIBUTE_TO_PACIFY,
  World,
  type GameState,
  type TimePressure,
} from "../src/sim";
import { DAY, YEAR } from "../src/sim/units";

function fleetGame(seed: number, timePressure: TimePressure = "standard"): { state: GameState; world: World } {
  const state = newGame({ seed, universe: { ...DEFAULT_UNIVERSE, species: "stripfleet" }, people: { ...DEFAULT_PEOPLE, timePressure } });
  return { state, world: new World(state.seed, state.worldGen ?? 9) };
}

function atTheirStar(state: GameState, world: World): string {
  const p = stripPlace(world)!;
  state.location = { kind: "space", systemId: p.systemId, pos: { x: world.system(p.systemId).edgeAU, y: 0 }, orbiting: null };
  return p.systemId;
}

const orders = { helm: "hold", guns: "hull", engineering: "guns", comms: "quiet" } as const;

describe("the strip-fleet (AW-315)", () => {
  it("keeps to a far star in its own universes, and the Remnant aren't there", () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { world } = fleetGame(seed);
      expect(stripPlace(world), `seed ${seed}`).not.toBeNull();
      expect(alienPlace(world)).toBeNull();
    }
    expect(stripPlace(new World(42))).toBeNull(); // a Remnant universe
  });

  it("arriving at their star: found, and a reaver demands half the hold; they won't talk, and an empty hold means a fight", () => {
    const { state, world } = fleetGame(3);
    stripOnArrival(state, world, atTheirStar(state, world));
    expect(state.stripFleet?.seenAt).toBeDefined();
    expect(state.encounter?.kind).toBe("strip");
    expect(state.encounter?.raider).toBe("strip-reaver");
    expect(answerHail(state, "talk").ok).toBe(false);
    state.ship.cargo = {};
    expect(answerHail(state, "pay").ok).toBe(true);
    expect(state.encounter?.stage).toBe("battle");
  });

  it("paying counts as tribute and pushes the hunt back", () => {
    const { state, world } = fleetGame(3);
    stripOnArrival(state, world, atTheirStar(state, world));
    stripState(state)!.hunt = 0.5;
    state.ship.cargo = { plicite: 20, copper: 20 };
    expect(answerHail(state, "pay").ok).toBe(true);
    expect(state.encounter).toBeUndefined();
    expect(state.stripFleet!.tribute).toBeGreaterThan(0);
    expect(state.stripFleet!.hunt).toBeLessThan(0.5);
  });

  it("beaten or struck to them: the hold stripped and the drives dead, but the ship survives", () => {
    const { state, world } = fleetGame(3);
    stripOnArrival(state, world, atTheirStar(state, world));
    state.ship.cargo = { copper: 30 };
    answerHail(state, "fight");
    const r = combatTurn(state, { ...orders, comms: "strike" });
    expect(r.ok && r.value.result?.outcome).toBe("surrendered");
    expect(Object.values(state.ship.cargo).reduce((a, b) => a + b, 0)).toBe(0);
    expect(state.ship.damage?.drives).toBe(100);
    const text = stripCripple(state);
    expect(text).toMatch(/tow/);
  });

  it("beating their ships earns respect; a scout's report to Helm pushes the hunt back", () => {
    const { state, world } = fleetGame(3);
    const f = stripState(state)!;
    f.stage = 3;
    f.hunt = 0.75;
    const charted = world.galaxy.systems.find((s) => s.charted && !s.home)!;
    for (let i = 0; i < 40 && !state.encounter; i++) stripOnArrival(state, world, charted.id);
    expect(state.encounter?.raider).toBe("strip-scout");
    answerHail(state, "fight");
    state.encounter!.enemy.hull = 1;
    state.encounter!.range = 0;
    for (let i = 0; i < 20 && state.encounter; i++) combatTurn(state, orders);
    expect(state.encounter).toBeUndefined();
    expect(f.respect).toBeGreaterThan(0);
    expect(f.hunt).toBeLessThan(0.75);
    const hunt = f.hunt;
    state.location = { kind: "intrepid" };
    stripOnDocked(state);
    expect(f.reports).toBe(0);
    expect(f.hunt).toBeLessThan(hunt);
  });

  it("tribute and respect together pacify them, unless they're the stubborn kind", () => {
    const seeds = Array.from({ length: 30 }, (_, i) => i + 1);
    const calm = seeds.find((s) => !stripStubborn(fleetGame(s).state.seed))!;
    const stubborn = seeds.find((s) => stripStubborn(fleetGame(s).state.seed))!;
    for (const [seed, peace] of [
      [calm, true],
      [stubborn, false],
    ] as const) {
      const { state, world } = fleetGame(seed);
      atTheirStar(state, world);
      stripState(state)!.respect = RESPECT_TO_PACIFY;
      state.ship.cargo = { plicite: 400 };
      const r = offerTribute(state, world);
      if (!r.ok) throw new Error(r.reason);
      expect(state.stripFleet!.tribute).toBeGreaterThanOrEqual(TRIBUTE_TO_PACIFY);
      expect(stripStanding(state)!.pacified).toBe(peace);
      expect(huntOn(state)).toBe(!peace);
      if (!peace) expect(stripStanding(state)!.stubbornKnown).toBe(true);
    }
  });
});

describe("the hunt (AW-314, AW-315)", () => {
  it("time alone carries it 40% of the way in the pressure's years; folds near home carry it faster", () => {
    const { state } = fleetGame(3, "standard");
    tickHunt(state, 8 * YEAR);
    expect(state.stripFleet!.hunt).toBeCloseTo(0.4, 2);
    const near = foldLoudness(INTREPID_POS, { x: INTREPID_POS.x + 4, y: INTREPID_POS.y });
    const far = foldLoudness({ x: INTREPID_POS.x + 20, y: INTREPID_POS.y }, { x: INTREPID_POS.x + 24, y: INTREPID_POS.y });
    expect(near).toBeGreaterThan(far);
    const before = state.stripFleet!.hunt;
    huntOnFold(state, INTREPID_POS, { x: INTREPID_POS.x + 4, y: INTREPID_POS.y });
    expect(state.stripFleet!.hunt).toBeGreaterThan(before);
  });

  it("off: no hunt; Brutal: much faster than Relaxed", () => {
    const off = fleetGame(3, "off").state;
    tickHunt(off, 5 * YEAR);
    expect(off.stripFleet?.hunt ?? 0).toBe(0);
    const brutal = fleetGame(3, "brutal").state;
    const relaxed = fleetGame(3, "relaxed").state;
    tickHunt(brutal, YEAR);
    tickHunt(relaxed, YEAR);
    expect(brutal.stripFleet!.hunt).toBeGreaterThan(3 * relaxed.stripFleet!.hunt);
  });

  it("warns as it comes, then ends the career: Shattered Dreams", () => {
    const { state, world } = fleetGame(3, "brutal");
    expect(shatteredDreams(state, world).ok).toBe(false);
    for (let i = 0; i < 400 && state.stripFleet?.arrivedAt === undefined; i++) advanceTime(state, 30 * DAY);
    expect(state.stripFleet!.stage).toBe(4);
    expect(state.journal.some((e) => e.text.startsWith("Final warning from Helm"))).toBe(true);
    const r = shatteredDreams(state, world);
    if (!r.ok) throw new Error(r.reason);
    expect(r.value.id).toBe("shattered");
    expect(endingText(state, "shattered", world).title).toBe("Shattered Dreams");
  });
});
