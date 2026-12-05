/** AW-297 phase 3: Harrow's Reserve, the pirate's ending. */
import { describe, expect, it } from "vitest";
import {
  combatTurn,
  hasLead,
  hearTheStory,
  infamy,
  land,
  landingBlockers,
  newGame,
  outposts,
  raiseHoard,
  hoardBlockers,
  hoardSpot,
  type RoverState,
  reserveLog,
  storyMarks,
  reputation,
  searchWreck,
  springQuartermaster,
  boardGhostShip,
  storyBlockers,
  trailPlaces,
  TRAIL_OPENS_AT,
  HOARD_VALUE,
  World,
  type GameState,
} from "../src/sim";

const FIGHT = { helm: "hold", guns: "hull", engineering: "guns", comms: "quiet" } as const;

/** Win the fight on the board: the enemy's hull is all but gone. */
function winFight(s: GameState): void {
  s.encounter!.enemy.hull = 1;
  for (let t = 0; t < 20 && s.encounter; t++) combatTurn(s, FIGHT);
  expect(s.encounter).toBeUndefined();
}

describe("Harrow's Reserve (AW-297)", () => {
  it("a universe with a den hangs the trail near it, out of Helm's sight, on a world the stock ship can land on; one without has none", () => {
    let withDen = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const w = new World(seed);
      const p = trailPlaces(w);
      const den = outposts(w).some((o) => o.clan === "freebooters");
      if (!den) {
        expect(p, `seed ${seed}`).toBeNull();
        continue;
      }
      withDen++;
      expect(p, `seed ${seed}`).not.toBeNull();
      expect(new Set([p!.wreck, p!.ghost, p!.hoard.systemId]).size).toBe(3);
      if (p!.station) expect(outposts(w).find((o) => o.id === p!.station)?.clan).toBe("helm");
      else {
        // Helm's prison transport keeps to the charted lanes (AW-326).
        const brig = w.galaxy.systems.find((x) => x.id === p!.brig)!;
        expect(brig.charted && !brig.home, `seed ${seed}`).toBe(true);
      }
      // The reserve's spot (AW-324): in the log's region, reachable from the landing without climbing.
      const spot = hoardSpot(w)!;
      expect(w.surface(p!.hoard.bodyId).regionAt(spot.x, spot.y), `seed ${seed}`).toBe(p!.hoard.region);
    }
    expect(withDen).toBeGreaterThan(0);
  });

  // Seed 16 has a den and a Helm station.
  it.each([16])("seed %i: the old hands talk only to a known name, and the trail leads from the story to the ending", (SEED) => {
    const w = new World(SEED);
    const s = newGame({ seed: SEED });
    const p = trailPlaces(w)!;
    const den = outposts(w).find((o) => o.clan === "freebooters")!;
    s.location = { kind: "surface", systemId: den.systemId, bodyId: den.bodyId, region: den.region, rover: null, ship: { ...den.pad }, globalCoords: true };
    s.ship.hull = "corsair";
    s.credits = 50_000;
    s.reputation = { ...(s.reputation ?? {}), freebooters: 30 };

    // 1. The story: not for a nobody.
    expect(storyBlockers(s, w).join(" ")).toMatch(/infamy 0 of/);
    s.stats.merchantsTaken = TRAIL_OPENS_AT;
    expect(infamy(s)).toBeGreaterThanOrEqual(TRAIL_OPENS_AT);
    expect(hearTheStory(s, w).ok).toBe(true);

    // Its page in the journal (AW-320): the lead in full, and where to go next.
    const wreckName = w.galaxy.systems.find((x) => x.id === p.wreck)!.name;
    const page = reserveLog(s, w)!;
    expect(page.found.map((f) => f.id)).toEqual(["story"]);
    expect(page.found[0]!.text).toContain(wreckName);
    expect(page.next).toContain(wreckName);
    // ...and a brass "!" on the star map (AW-325).
    expect(storyMarks(s, w).get(p.wreck)?.map((m) => m.path)).toEqual(["harrow"]);
    // A save from before the text was kept finds it in the journal.
    delete s.infamy!.leads[0]!.text;
    expect(reserveLog(s, w)!.found[0]!.text).toContain(wreckName);

    // 2. The shuttle's wreck.
    s.location = { kind: "space", systemId: p.wreck, pos: { x: 2, y: 0 }, orbiting: null };
    expect(searchWreck(s, w).ok).toBe(true);
    expect(hasLead(s, "charts")).toBe(true);

    // 3. The quartermaster: the station's cutter fights, and Helm knows.
    const st = outposts(w).find((o) => o.id === p.station);
    s.location = st ? { kind: "space", systemId: st.systemId, pos: { x: 0, y: 0 }, orbiting: st.bodyId } : { kind: "space", systemId: p.brig!, pos: { x: 2, y: 0 }, orbiting: null };
    expect(springQuartermaster(s, w).ok).toBe(true);
    expect(s.encounter?.trailStep).toBe("quartermaster");
    winFight(s);
    expect(hasLead(s, "quartermaster")).toBe(true);
    expect(reputation(s, "helm")).toBeLessThanOrEqual(-30);

    // 4. The ghost ship, and the salvagers alongside her.
    s.location = { kind: "space", systemId: p.ghost, pos: { x: 2, y: 0 }, orbiting: null };
    expect(boardGhostShip(s, w).ok).toBe(true);
    expect(s.encounter?.raiderName).toMatch(/salvage/);
    winFight(s);
    expect(hasLead(s, "log")).toBe(true);

    // 5. The reserve: land in the log's region and raise it.
    s.location = { kind: "space", systemId: p.hoard.systemId, pos: { x: 0, y: 0 }, orbiting: p.hoard.bodyId };
    if (!s.scannedBodies.includes(p.hoard.bodyId)) s.scannedBodies.push(p.hoard.bodyId);
    s.ship.fuel = 60;
    expect(landingBlockers(s, w, p.hoard.region)).toEqual([]);
    expect(land(s, w, p.hoard.region).ok).toBe(true);
    // Not from the ship: the rover has to stand on the spot the log marks (AW-324).
    expect(hoardBlockers(s, w).join(" ")).toMatch(/spot the log marks/);
    const spot = hoardSpot(w)!;
    (s.location as unknown as { rover: RoverState }).rover = { x: spot.x, y: spot.y, energy: 100, cargo: {} } as RoverState;
    expect(hoardBlockers(s, w)).toEqual([]);
    const before = s.credits;
    const r = raiseHoard(s, w);
    expect(r.ok).toBe(true);
    expect(s.ending?.id).toBe("infamy");
    expect(s.credits - before).toBe(HOARD_VALUE);
    expect(s.ending?.report.hoard).toBe(HOARD_VALUE);
  });

  it("breaking off from the salvagers leaves the ghost ship for another try", () => {
    const SEED = 16;
    const w = new World(SEED);
    const s = newGame({ seed: SEED });
    const p = trailPlaces(w)!;
    s.ship.hull = "corsair";
    s.infamy = { leads: [{ id: "story", t: 0 }, { id: "charts", t: 0 }, { id: "quartermaster", t: 0 }] };
    s.location = { kind: "space", systemId: p.ghost, pos: { x: 2, y: 0 }, orbiting: null };
    expect(boardGhostShip(s, w).ok).toBe(true);
    for (let t = 0; t < 40 && s.encounter; t++) combatTurn(s, { helm: "open", guns: "hull", engineering: "shields", comms: "quiet" });
    if (!hasLead(s, "log")) {
      expect(s.encounter).toBeUndefined();
      expect(boardGhostShip(s, w).ok).toBe(true);
    }
  });
});
