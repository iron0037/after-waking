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
  alienPatience,
  answerPhrase,
  deserialize,
  nextPhrase,
  PATIENCE_MAX,
  phraseView,
  RECORDING_PAY,
  serialize,
  speciesOf,
  strikeChance,
  topicDone,
  waitWithAliens,
  universeOf,
  universeSeed,
  World,
  DEFAULT_UNIVERSE,
  type GameState,
} from "../src/sim";
import type { AlienPhrase } from "../src/data/aliens";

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

describe("talking with them (AW-279, AW-327)", () => {
  function landed(): { s: GameState; w: World } {
    const { s, w } = overTheirWorld();
    scanBody(s, w);
    expect(land(s, w, alienPlace(w)!.region).ok).toBe(true);
    return { s, w };
  }
  const rightIndex = (s: GameState, w: World, ph: AlienPhrase) => phraseView(s, w, ph).options.findIndex((o) => o.text === ph.meaning);
  const wrongIndex = (s: GameState, w: World, ph: AlienPhrase) => phraseView(s, w, ph).options.findIndex((o) => o.text !== ph.meaning && o.status === "open");
  /** Plenty of patience, so a test can talk as long as it likes. */
  const rested = (s: GameState) => {
    s.aliens!.patience = PATIENCE_MAX;
    s.aliens!.patienceAt = s.time;
  };

  it("a right reading teaches its words; understanding is the share of their language known; a topic is told when every phrase is understood", () => {
    const { s, w } = landed();
    const sp = speciesOf(w)!;
    expect(openTopics(s, w).map((t) => t.id)).toEqual(["greeting"]);
    const greeting = openTopics(s, w)[0]!;
    const first = nextPhrase(s, greeting)!;
    expect(phraseView(s, w, first).words.every((x) => x.gloss === null)).toBe(true);
    const before = s.time;
    const r = answerPhrase(s, w, first.id, rightIndex(s, w, first));
    expect(r.ok && r.value.right).toBe(true);
    expect(s.time).toBeGreaterThan(before);
    expect(s.aliens!.words).toEqual(expect.arrayContaining(first.words));
    expect(s.aliens!.understanding).toBe(Math.round((100 * new Set(first.words).size) / sp.words.length));
    expect(s.aliens!.recordings).toBe(1);
    // Words they know show translated in later phrases.
    const later = nextPhrase(s, greeting)!;
    const shared = later.words.filter((x) => first.words.includes(x));
    for (const x of phraseView(s, w, later).words) expect(x.gloss !== null).toBe(shared.includes(x.id));
    // The rest of the greeting: the topic is told, and the next one opens.
    for (let k = 0; k < 10 && !topicDone(s, greeting); k++) {
      rested(s);
      const ph = nextPhrase(s, greeting)!;
      expect(answerPhrase(s, w, ph.id, rightIndex(s, w, ph)).ok).toBe(true);
    }
    expect(topicDone(s, greeting)).toBe(true);
    expect(s.aliens!.topics).toContain("greeting");
    expect(openTopics(s, w).map((t) => t.id)).toContain("names");
  });

  it("a wrong reading teaches nothing and is ruled out next time", () => {
    const { s, w } = landed();
    const ph = nextPhrase(s, openTopics(s, w)[0]!)!;
    const wrong = wrongIndex(s, w, ph);
    const r = answerPhrase(s, w, ph.id, wrong);
    expect(r.ok && r.value.right).toBe(false);
    expect(s.aliens!.words ?? []).toEqual([]);
    expect(s.aliens!.recordings).toBe(0);
    expect(phraseView(s, w, ph).options[wrong]!.status).toBe("tried");
    expect(answerPhrase(s, w, ph.id, wrong).ok).toBe(false);
  });

  it("their patience runs out after a few attempts, and comes back a day at a time", () => {
    const { s, w } = landed();
    const ph = nextPhrase(s, openTopics(s, w)[0]!)!;
    for (let k = 0; k < PATIENCE_MAX; k++) {
      const pick = phraseView(s, w, ph).options.findIndex((o) => o.status === "open" && o.text !== ph.meaning);
      // Two wrong readings, then the right one: three attempts. Then on to the next phrase.
      const target = pick >= 0 ? ph : nextPhrase(s, openTopics(s, w)[0]!)!;
      const idx = pick >= 0 ? pick : rightIndex(s, w, target);
      expect(answerPhrase(s, w, target.id, idx).ok).toBe(true);
    }
    expect(alienPatience(s)).toBe(0);
    const any = nextPhrase(s, openTopics(s, w)[0]!)!;
    expect(answerPhrase(s, w, any.id, rightIndex(s, w, any)).ok).toBe(false);
    expect(waitWithAliens(s, w).ok).toBe(true);
    expect(alienPatience(s)).toBe(1);
  });

  it("a seasoned comms officer rules wrong readings out more often than a green one", () => {
    const { s, w } = landed();
    const comms = s.crew!.find((c) => c.station === "comms")!;
    const phrases = speciesOf(w)!.topics.flatMap((t) => t.phrases);
    comms.xp = 0;
    const green = phrases.filter((ph) => phraseView(s, w, ph).options.some((o) => o.status === "struck")).length;
    comms.xp = 50_000;
    expect(strikeChance(s)).toBeGreaterThan(0.3);
    const seasoned = phrases.filter((ph) => phraseView(s, w, ph).options.some((o) => o.status === "struck"));
    expect(seasoned.length).toBeGreaterThan(green);
    expect(seasoned.length).toBeGreaterThan(0);
    // Never the right one.
    for (const ph of seasoned) expect(phraseView(s, w, ph).options.find((o) => o.status === "struck")!.text).not.toBe(ph.meaning);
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

  it("they sell fuel from the start, and the Lyceum buys the recordings and works out words from them", () => {
    const { s, w } = landed();
    s.ship.fuel = 10;
    expect(buyAlienFuel(s, w, 20).ok).toBe(true);
    expect(s.ship.fuel).toBe(30);
    const greeting = openTopics(s, w)[0]!;
    for (let k = 0; k < 2; k++) {
      rested(s);
      const ph = nextPhrase(s, greeting)!;
      answerPhrase(s, w, ph.id, rightIndex(s, w, ph));
    }
    const known = s.aliens!.words!.length;
    expect(handInRecordings(s).ok).toBe(false);
    s.location = { kind: "intrepid" };
    const credits = s.credits;
    expect(handInRecordings(s).ok).toBe(true);
    expect(s.credits).toBe(credits + 2 * RECORDING_PAY);
    expect(s.aliens!.words!.length).toBe(known + 1);
    expect(s.aliens!.recordings).toBe(0);
  });

  it("a save from before the language keeps its understanding: raised topics count as told", () => {
    const { s, w } = landed();
    const old = s.aliens!;
    old.topics = ["greeting", "names"];
    old.understanding = 50;
    delete old.words;
    delete old.solved;
    const back = deserialize(serialize(s));
    expect(back.aliens!.understanding).toBeGreaterThanOrEqual(50);
    const sp = speciesOf(w)!;
    for (const ph of sp.topics.find((t) => t.id === "names")!.phrases) expect(back.aliens!.solved).toContain(ph.id);
    // Everyone else is still to talk to.
    expect(back.aliens!.solved).not.toContain(sp.topics.find((t) => t.id === "trade")!.phrases[0]!.id);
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
