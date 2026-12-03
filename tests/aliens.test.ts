/** AW-279: first contact with the Remnant (docs/aliens.md, phase 1). */
import { describe, expect, it } from "vitest";
import {
  alienOutpostHere,
  alienPlace,
  aliensOn,
  buyAlienFuel,
  CHARTS_AT,
  handInRecordings,
  land,
  landingBlockers,
  newGame,
  openTopics,
  outposts,
  scanBody,
  shareCharts,
  surveyBody,
  talkGain,
  talkWithAliens,
  universeOf,
  universeSeed,
  World,
  DEFAULT_UNIVERSE,
  type GameState,
} from "../src/sim";

describe("the aliens setting (AW-279)", () => {
  it("is on by default, for old seeds too, and can be turned off", () => {
    expect(aliensOn(42)).toBe(true);
    expect(universeOf(universeSeed(42, DEFAULT_UNIVERSE)).aliens).toBe(true);
    const off = universeSeed(42, { ...DEFAULT_UNIVERSE, aliens: false });
    expect(universeOf(off).aliens).toBe(false);
    expect(alienPlace(new World(off))).toBeNull();
    // The other settings survive the extra bit.
    const busy = universeSeed(7, { ...DEFAULT_UNIVERSE, stars: 40, outposts: 7, aliens: false });
    expect(universeOf(busy)).toMatchObject({ stars: 40, outposts: 7, aliens: false });
  });
});

describe("where they are (AW-279)", () => {
  it("one outpost at a far uncharted star with no clan outpost, on a world the stock ship can land on", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const w = new World(seed);
      const p = alienPlace(w);
      expect(p, `seed ${seed}`).not.toBeNull();
      const sys = w.galaxy.systems.find((s) => s.id === p!.systemId)!;
      expect(sys.charted || sys.home).toBe(false);
      expect(outposts(w).some((o) => o.systemId === p!.systemId)).toBe(false);
      const { body } = w.body(p!.bodyId);
      expect(body.sea).toBeFalsy();
      expect(p!.region).toBeLessThan(body.regions);
    }
  });
});

/** Orbiting their world, fuelled and with credits. */
function overTheirWorld(seed = 42): { s: GameState; w: World } {
  const w = new World(seed);
  const s = newGame({ seed });
  const p = alienPlace(w)!;
  s.location = { kind: "space", systemId: p.systemId, pos: { x: 1, y: 0 }, orbiting: p.bodyId };
  s.ship.fuel = 60;
  s.credits = 50_000;
  return { s, w };
}

describe("finding them (AW-279)", () => {
  it("a scan shows the signal, a survey marks the region, and landing there is first contact", () => {
    const { s, w } = overTheirWorld();
    const p = alienPlace(w)!;
    expect(scanBody(s, w).ok).toBe(true);
    expect(s.aliens?.signalSeen).toBeDefined();
    expect(s.aliens?.regionKnown).toBeUndefined();
    expect(surveyBody(s, w).ok).toBe(true);
    expect(s.aliens?.regionKnown).toBeDefined();
    expect(landingBlockers(s, w, p.region)).toEqual([]);
    expect(land(s, w, p.region).ok).toBe(true);
    expect(alienOutpostHere(s, w)).not.toBeNull();
    expect(s.aliens?.met).toBeDefined();
  });
});

describe("talking with them (AW-279)", () => {
  function landed(): { s: GameState; w: World } {
    const { s, w } = overTheirWorld();
    scanBody(s, w);
    expect(land(s, w, alienPlace(w)!.region).ok).toBe(true);
    return { s, w };
  }

  it("each conversation adds understanding and a recording, and more topics open as it grows", () => {
    const { s, w } = landed();
    expect(openTopics(s, w).map((t) => t.id)).toEqual(["greeting"]);
    const before = s.time;
    expect(talkWithAliens(s, w, "greeting").ok).toBe(true);
    expect(s.time).toBeGreaterThan(before);
    expect(s.aliens!.understanding).toBeGreaterThan(0);
    expect(s.aliens!.recordings).toBe(1);
    expect(talkWithAliens(s, w, "names").ok).toBe(false);
    for (let i = 0; i < 60 && s.aliens!.understanding < 30; i++) talkWithAliens(s, w, openTopics(s, w).at(-1)!.id);
    expect(openTopics(s, w).map((t) => t.id)).toContain("trade");
  });

  it("a better comms officer learns faster; old ground teaches less", () => {
    const { s, w } = landed();
    const comms = s.crew!.find((c) => c.station === "comms")!;
    comms.xp = 0;
    const green = talkGain(s, "greeting");
    comms.xp = 5000;
    expect(talkGain(s, "greeting")).toBeGreaterThan(green);
    talkWithAliens(s, w, "greeting");
    expect(talkGain(s, "greeting")).toBeLessThan(talkGain(s, "names"));
  });

  it("charts please them once they understand what charts are", () => {
    const { s, w } = landed();
    s.visitedSystems = ["s1", "s2", "s3"];
    expect(shareCharts(s, w).ok).toBe(false);
    s.aliens!.understanding = CHARTS_AT;
    const rep = s.aliens!.rep;
    const r = shareCharts(s, w);
    expect(r.ok && r.value).toBe(3);
    expect(s.aliens!.rep).toBe(rep + 3);
    expect(shareCharts(s, w).ok).toBe(false);
  });

  it("they sell fuel from the start, and the Lyceum buys the recordings", () => {
    const { s, w } = landed();
    s.ship.fuel = 10;
    expect(buyAlienFuel(s, w, 20).ok).toBe(true);
    expect(s.ship.fuel).toBe(30);
    talkWithAliens(s, w, "greeting");
    const u = s.aliens!.understanding;
    expect(handInRecordings(s).ok).toBe(false);
    s.location = { kind: "intrepid" };
    const credits = s.credits;
    expect(handInRecordings(s).ok).toBe(true);
    expect(s.credits).toBeGreaterThan(credits);
    expect(s.aliens!.understanding).toBeGreaterThan(u);
    expect(s.aliens!.recordings).toBe(0);
  });
});

describe("hints (AW-279)", () => {
  it("the Covenant names their star once they know you; a long trip home can bring a rumor; neither repeats", async () => {
    const { aliensOnDocked, aliensRumor, aliensOnSpecimens } = await import("../src/sim");
    const w = new World(42);
    const p = alienPlace(w)!;
    const s = newGame({ seed: 42 });
    aliensOnDocked(s, w, 10);
    expect(s.aliens?.hints ?? []).not.toContain("covenant");
    s.clues = [{ id: "seams", t: 0 }] as typeof s.clues;
    aliensOnDocked(s, w, 10);
    expect(s.aliens!.hints).toContain("covenant");
    expect(s.journal.at(-1)!.text).toContain(w.galaxy.systems.find((x) => x.id === p.systemId)!.name);
    aliensRumor(s, w, 1);
    expect(s.aliens!.hints).toContain("rumor");
    const n = s.journal.length;
    aliensRumor(s, w, 1);
    expect(s.journal.length).toBe(n);
    // A specimen from near their star, sold to the Lyceum.
    const near = w.galaxy.systems.find((x) => x.id !== p.systemId && sim(w, x.id, p.systemId) <= 8);
    if (!near) throw new Error("seed 42 should have a star within 8 ly of theirs");
    aliensOnSpecimens(s, w, [`${near.id}.p1`]);
    expect(s.aliens!.hints).toContain("lyceum");
  });
});

function sim(w: World, a: string, b: string): number {
  const pa = w.galaxy.systems.find((x) => x.id === a)!.pos;
  const pb = w.galaxy.systems.find((x) => x.id === b)!.pos;
  return Math.hypot(pa.x - pb.x, pa.y - pb.y);
}
