/**
 * The README's shots (AW-331), for capture.mjs. `setup(base)` and `steps()` run inside the game's page, one at a time,
 * so each is self-contained: it can use `S` (capture.mjs's helpers) and dynamic imports of the game's modules, and
 * nothing else from this file. `setup` gets the base save (a 14-trip career the bot played) and returns the save to
 * load, or nothing to stay on the title screen.
 */

export const SHOTS = [
  {
    // The hero: a world's surface with the rover out, plants and creatures on swept ground.
    name: "surface",
    async setup(base) {
      const sim = await S.sim();
      const s = sim.deserialize(base);
      s.levelUps = [];
      s.guidance = false;
      const w = new sim.World(s.seed);
      // A living terrestrial world, and its region with the most creatures and plants.
      let best = null;
      for (const sys of w.galaxy.systems) {
        for (const b of w.system(sys.id).bodies) {
          if (b.kind !== "terrestrial" || !b.life || b.regions < 4 || (b.waterShare ?? 0) > 0.4) continue;
          const surface = w.surface(b.id);
          for (let r = 0; r < Math.min(b.regions, 12); r++) {
            const score = surface.creatures(r).length * 2 + surface.flora(r).length;
            if (!best || score > best.score) best = { sys: sys.id, body: b.id, region: r, score };
          }
        }
      }
      s.location = { kind: "space", systemId: best.sys, pos: { x: 1, y: 0 }, orbiting: best.body };
      s.ship.fuel = 80;
      sim.scanBody(s, w);
      const landed = sim.land(s, w, best.region);
      if (!landed.ok) throw new Error(landed.reason);
      const out = sim.deployRover(s, w);
      if (!out.ok) throw new Error(out.reason);
      for (let i = 0; i < 6; i++) if (!sim.autoExplore(s, w).ok) break;
      s.levelUps = [];
      return sim.serialize(s);
    },
    async steps() {
      await S.click("Continue Game");
      await S.sleep(2500);
      await S.click("+");
    },
    wait: 3000,
  },
  {
    name: "starmap",
    async setup(base) {
      const sim = await S.sim();
      const s = sim.deserialize(base);
      s.levelUps = [];
      s.guidance = false;
      return sim.serialize(s);
    },
    async steps() {
      await S.click("Continue Game");
      await S.sleep(500);
      S.key("m");
    },
  },
  {
    // A busy system from orbit: the one with the most worlds, scanned, with a terrestrial world (or the first) in orbit.
    name: "system",
    async setup(base) {
      const sim = await S.sim();
      const s = sim.deserialize(base);
      s.levelUps = [];
      s.guidance = false;
      const w = new sim.World(s.seed);
      const sys = [...w.galaxy.systems].sort((a, b) => w.system(b.id).bodies.length - w.system(a.id).bodies.length)[0];
      const bodies = w.system(sys.id).bodies;
      for (const b of bodies) {
        s.location = { kind: "space", systemId: sys.id, pos: { x: 1, y: 0 }, orbiting: b.id };
        sim.scanBody(s, w);
      }
      const home = bodies.find((b) => b.kind === "terrestrial") ?? bodies[0];
      s.location = { kind: "space", systemId: sys.id, pos: { x: 1, y: 0 }, orbiting: home.id };
      s.ship.fuel = 80;
      s.levelUps = [];
      return sim.serialize(s);
    },
    async steps() {
      await S.click("Continue Game");
    },
    wait: 2500,
  },
  {
    // A raider fight, a couple of turns in.
    name: "combat",
    async setup(base) {
      const sim = await S.sim();
      const s = sim.deserialize(base);
      s.levelUps = [];
      s.guidance = false;
      const w = new sim.World(s.seed);
      const sys = w.galaxy.systems.find((x) => !x.home);
      s.location = { kind: "space", systemId: sys.id, pos: { x: 2, y: 0 }, orbiting: null };
      const target = { bodyId: w.system(sys.id).bodies[0].id };
      sim.startContact(s, w, sys.id, { fraction: 0.5, raider: "corsair" }, target, "the inner worlds", 600);
      sim.answerContact(s, "engage");
      if (s.encounter?.stage === "hail") sim.answerHail(s, "fight");
      for (let i = 0; i < 2 && s.encounter?.stage === "battle"; i++) sim.combatTurn(s, sim.autoOrders(s, "fight"));
      s.levelUps = [];
      return sim.serialize(s);
    },
    async steps() {
      await S.click("Continue Game");
    },
  },
  {
    name: "crew",
    async setup(base) {
      const sim = await S.sim();
      const s = sim.deserialize(base);
      s.levelUps = [];
      s.guidance = false;
      return sim.serialize(s);
    },
    async steps() {
      await S.click("Continue Game");
      await S.click("Crew (O)");
    },
  },
  {
    // The Remnant's outpost, a few words into their language.
    name: "remnant",
    async setup(base) {
      const sim = await S.sim();
      const s = sim.deserialize(base);
      s.levelUps = [];
      s.guidance = false;
      const w = new sim.World(s.seed);
      const p = sim.alienPlace(w);
      s.location = { kind: "space", systemId: p.systemId, pos: { x: 1, y: 0 }, orbiting: p.bodyId };
      s.ship.fuel = 80;
      sim.scanBody(s, w);
      sim.surveyBody(s, w);
      const landed = sim.land(s, w, p.region);
      if (!landed.ok) throw new Error(landed.reason);
      // Read a few phrases right, so the glossary has words in it.
      for (let i = 0; i < 3; i++) {
        const topic = sim.openTopics(s, w).find((t) => !sim.topicDone(s, t));
        const ph = topic && sim.nextPhrase(s, topic);
        if (!ph) break;
        const right = sim.phraseView(s, w, ph).options.findIndex((o) => o.text === ph.meaning);
        s.aliens.patience = sim.PATIENCE_MAX;
        s.aliens.patienceAt = s.time;
        sim.answerPhrase(s, w, ph.id, right);
      }
      s.aliens.patience = sim.PATIENCE_MAX;
      s.aliens.patienceAt = s.time;
      s.levelUps = [];
      return sim.serialize(s);
    },
    async steps() {
      await S.click("Continue Game");
      // The surface opens first and settles; entering before then is undone.
      await S.sleep(2000);
      await S.click("Enter the Echo");
      await S.click("Talk about it");
    },
  },
  {
    // The creatures' pages, mostly filled in.
    name: "compendium",
    async setup(base) {
      const sim = await S.sim();
      const { CREATURES } = await import("/src/data/creatures.ts");
      const s = sim.deserialize(base);
      s.levelUps = [];
      s.guidance = false;
      CREATURES.forEach((c, i) => {
        if (i % 5 !== 3) s.compendium[`fauna:${c.id}`] ??= { t: s.time, where: "the Verge" };
      });
      return sim.serialize(s);
    },
    async steps() {
      await S.click("Continue Game");
      await S.click("Compendium");
      await S.click("Fauna");
    },
  },
  {
    // The animated header: intro panels 2, 4, 5 and 7 (departure, the anomaly, waking, your freighter), about three
    // seconds each; make_gif.py turns the frames into an animated WebP.
    name: "trailer",
    async steps() {
      await S.click("New Game");
      await S.click("Next: the Verge");
      await S.click("Begin");
      await S.sleep(1200);
      S.key("ArrowRight");
      await S.sleep(1500);
      // Step on to panels 4, 5 and 7 while the frames are recorded.
      (async () => {
        for (const presses of [2, 1, 2]) {
          await S.sleep(3200);
          for (let i = 0; i < presses; i++) S.key("ArrowRight");
        }
      })();
    },
    wait: 0,
    frames: { count: 130, every: 100 },
  },
];
