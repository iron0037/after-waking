/** AW-312: A New Home, the Remnant's ending. */
import { describe, expect, it } from "vitest";
import { BASE_STATS } from "../src/data/ship";
import {
  alienPlace,
  aliensOnLanding,
  answerPhrase,
  COLONY_RELICS,
  councilBlockers,
  councilVotes,
  digBlockers,
  digRelic,
  landingAccess,
  newGame,
  newHomePlaces,
  nextPhrase,
  openTopics,
  phraseView,
  putToCouncil,
  relicsAboard,
  relicSite,
  returnRelics,
  scanBody,
  surveyBody,
  World,
  type GameState,
  type RelicId,
  type RoverState,
} from "../src/sim";

describe("the places of A New Home (AW-312)", () => {
  it("three colony worlds near their star, a harder homeworld farther out, and a garden, in every universe with the Remnant", () => {
    let harsh = 0;
    let earthlike = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const w = new World(seed);
      const p = newHomePlaces(w);
      expect(p, `seed ${seed}`).not.toBeNull();
      const systems = new Set([...p!.colonies.map((c) => c.systemId), p!.homeworld.systemId, p!.garden.systemId, alienPlace(w)!.systemId]);
      expect(systems.size, `seed ${seed}`).toBe(6);
      for (const c of p!.colonies) {
        expect(landingAccess(w.body(c.bodyId).body, BASE_STATS.ratings).ok).toBe(true);
        expect(w.surface(c.bodyId).regionAt(c.spot.x, c.spot.y)).toBe(c.region);
      }
      if (!landingAccess(w.body(p!.homeworld.bodyId).body, BASE_STATS.ratings).ok) harsh++;
      if (["terrestrial", "ocean"].includes(w.body(p!.garden.bodyId).body.kind)) earthlike++;
    }
    // Most homeworlds need better gear than a stock ship.
    expect(harsh).toBeGreaterThan(15);
    // And nearly every garden is earthlike.
    expect(earthlike).toBeGreaterThan(20);
  });
});

/** Landed with the rover on a relic site. */
function onSite(s: GameState, w: World, id: RelicId): void {
  const site = relicSite(w, id)!;
  s.location = {
    kind: "surface",
    systemId: site.systemId,
    bodyId: site.bodyId,
    region: site.region,
    rover: { x: site.spot.x, y: site.spot.y, energy: 100, cargo: {} } as RoverState,
    ship: w.surface(site.bodyId).landing(site.region),
    globalCoords: true,
  };
}

/** Landed at the Echo. */
function atEcho(s: GameState, w: World): void {
  const p = alienPlace(w)!;
  s.location = { kind: "surface", systemId: p.systemId, bodyId: p.bodyId, region: p.region, rover: null, ship: p.pad, globalCoords: true };
}

/** In orbit over a world, scanned. */
function over(s: GameState, systemId: string, bodyId: string): void {
  s.location = { kind: "space", systemId, pos: { x: 1, y: 0 }, orbiting: bodyId };
  s.ship.fuel = 60;
}

/** Understand every phrase of the open topics (as far as the gates allow). */
function talkAll(s: GameState, w: World): void {
  for (let guard = 0; guard < 60; guard++) {
    const t = openTopics(s, w).find((x) => nextPhrase(s, x));
    if (!t) return;
    s.aliens!.patience = 4;
    s.aliens!.patienceAt = s.time;
    const ph = nextPhrase(s, t)!;
    expect(answerPhrase(s, w, ph.id, phraseView(s, w, ph).options.findIndex((o) => o.text === ph.meaning)).ok).toBe(true);
  }
}

describe("the road to A New Home (AW-312)", () => {
  it("their past opens the colonies; relics come home and open topics; the homeworld names the garden; the council decides", () => {
    const SEED = 42;
    const w = new World(SEED);
    const s = newGame({ seed: SEED });
    const p = newHomePlaces(w)!;
    s.credits = 100_000;
    atEcho(s, w);
    aliensOnLanding(s, w, alienPlace(w)!.bodyId, alienPlace(w)!.region);
    talkAll(s, w);
    // Understanding stops short of the fragments without a relic.
    const a = s.aliens!;
    expect(a.topics).toContain("past");
    expect(openTopics(s, w).map((t) => t.id)).not.toContain("fragments");
    expect(a.home?.colonyAsk).toBeDefined();

    // A colony: a scan shows the ruins, the rover digs on the marked site.
    for (const id of COLONY_RELICS) {
      const site = relicSite(w, id)!;
      over(s, site.systemId, site.bodyId);
      expect(scanBody(s, w).ok).toBe(true);
      expect(a.home!.seen).toContain(id);
      onSite(s, w, id);
      expect(digBlockers(s, w)).toEqual([]);
      expect(digRelic(s, w).ok).toBe(true);
      if (id === "colony-1") {
        // Bring the first one back: the fragments open.
        atEcho(s, w);
        const rep = a.rep;
        expect(returnRelics(s, w).ok).toBe(true);
        expect(a.rep).toBeGreaterThan(rep);
        expect(openTopics(s, w).map((t) => t.id)).toContain("fragments");
      }
    }
    expect(relicsAboard(s)).toEqual(["colony-2", "colony-3"]);
    atEcho(s, w);
    expect(returnRelics(s, w).ok).toBe(true);
    talkAll(s, w);
    expect(a.topics).toContain("intrepid");
    expect(a.home!.homeAsk).toBeDefined();

    // Their test: the homeworld.
    const home = relicSite(w, "homeworld")!;
    over(s, home.systemId, home.bodyId);
    scanBody(s, w);
    onSite(s, w, "homeworld");
    expect(digRelic(s, w).ok).toBe(true);
    atEcho(s, w);
    expect(returnRelics(s, w).ok).toBe(true);
    expect(a.home!.gardenNamed).toBeDefined();

    // The garden, surveyed.
    over(s, p.garden.systemId, p.garden.bodyId);
    if (!s.scannedBodies.includes(p.garden.bodyId)) expect(scanBody(s, w).ok).toBe(true);
    expect(surveyBody(s, w).ok).toBe(true);
    expect(a.home!.gardenSurveyed).toBeDefined();

    // The council: not without friends. The Covenant always says no.
    s.location = { kind: "intrepid" };
    s.reputation = { lyceum: 0, freebooters: 0, diggers: 0, exchange: 0, covenant: 90, midshipmen: 0, helm: 0 };
    expect(councilVotes(s).find((v) => v.clan === "covenant")!.yes).toBe(false);
    const first = putToCouncil(s, w);
    expect(first.ok && first.value.passed).toBe(false);
    expect(councilBlockers(s, w).join(" ")).toMatch(/hear it again/);
    s.time += 31 * 24 * 60;
    s.reputation = { ...s.reputation, lyceum: 30, freebooters: 30, diggers: 30, exchange: 30 };
    const second = putToCouncil(s, w);
    expect(second.ok && second.value.passed).toBe(true);
    expect(s.ending?.id).toBe("newhome");
    expect(s.ending?.report.relics).toBe(4);
  });

  it("nothing to dig before they ask, or away from the marked site", () => {
    const w = new World(42);
    const s = newGame({ seed: 42 });
    onSite(s, w, "colony-1");
    expect(digRelic(s, w).ok).toBe(false);
  });
});
