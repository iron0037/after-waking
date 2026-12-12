/** AW-314: the time-pressure setting; AW-315: the alien species rolled by rank and packed into the seed. */
import { describe, expect, it } from "vitest";
import {
  applyPreset,
  DEFAULT_UNIVERSE,
  forcedSpecies,
  difficultyOfState,
  HUNT_YEARS,
  newGame,
  rollSpecies,
  timePressureOf,
  universeOf,
  universeSeed,
} from "../src/sim";

describe("time pressure (AW-314)", () => {
  it("each rank sets its own pressure, from Off to Brutal", () => {
    expect(applyPreset("ensign", DEFAULT_UNIVERSE).people.timePressure).toBe("off");
    expect(applyPreset("lieutenant", DEFAULT_UNIVERSE).people.timePressure).toBe("relaxed");
    expect(applyPreset("commander", DEFAULT_UNIVERSE).people.timePressure).toBe("standard");
    expect(applyPreset("captain", DEFAULT_UNIVERSE).people.timePressure).toBe("tight");
    expect(applyPreset("admiral", DEFAULT_UNIVERSE).people.timePressure).toBe("brutal");
    expect(HUNT_YEARS).toEqual({ off: null, relaxed: 12, standard: 8, tight: 5, brutal: 3 });
  });

  it("changing it makes the career Custom; older careers count as Standard and keep their rank", () => {
    const { universe, people } = applyPreset("commander", DEFAULT_UNIVERSE);
    expect(difficultyOfState(newGame({ seed: 5, universe, people: { ...people, timePressure: "brutal" } }))).toBe("custom");
    const old = newGame({ seed: 5 });
    delete old.settings!.timePressure;
    expect(timePressureOf(old)).toBe("standard");
    expect(difficultyOfState(old)).toBe("commander");
  });
});

describe("the alien species (AW-315)", () => {
  it("older seeds keep the Remnant; the species rides in the seed", () => {
    expect(universeOf(42).species).toBe("remnant");
    const s = universeSeed(42, { ...DEFAULT_UNIVERSE, species: "stripfleet" });
    expect(universeOf(s).species).toBe("stripfleet");
    expect(universeOf(s).stars).toBe(DEFAULT_UNIVERSE.stars);
  });

  it("rolled by rank: never the strip-fleet for an Ensign, about half the time at Commander, mostly at Admiral", () => {
    const share = (rank: "ensign" | "commander" | "admiral") => {
      const { universe, people } = applyPreset(rank, DEFAULT_UNIVERSE);
      let n = 0;
      for (let seed = 1; seed <= 400; seed++) if (rollSpecies(seed, universe, people) === "stripfleet") n++;
      return n / 400;
    };
    expect(share("ensign")).toBe(0);
    expect(share("commander")).toBeGreaterThan(0.4);
    expect(share("commander")).toBeLessThan(0.6);
    expect(share("admiral")).toBeGreaterThan(0.65);
  });

  it("a new game rolls it (the same seed and rank, the same aliens), unless named or aliens are off", () => {
    const { universe, people } = applyPreset("commander", DEFAULT_UNIVERSE);
    const a = newGame({ seed: 77, universe, people });
    const b = newGame({ seed: 77, universe, people });
    expect(universeOf(a.seed).species).toBe(universeOf(b.seed).species);
    expect(universeOf(newGame({ seed: 77, universe: { ...universe, species: "remnant" }, people }).seed).species).toBe("remnant");
    expect(universeOf(newGame({ seed: 77, universe: { ...universe, aliens: false }, people }).seed).species).toBe("remnant");
  });
});

describe("the playtest switch (AW-315)", () => {
  it("?aliens=stripfleet or ?aliens=remnant forces the species; anything else leaves it to the roll", () => {
    expect(forcedSpecies("?aliens=stripfleet")).toBe("stripfleet");
    expect(forcedSpecies("?seed=1&aliens=remnant")).toBe("remnant");
    expect(forcedSpecies("?aliens=velesh")).toBeUndefined();
    expect(forcedSpecies("")).toBeUndefined();
  });
});
