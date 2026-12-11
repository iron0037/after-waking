/** AW-313: difficulty presets. Five ranks set the rules at once; any single change makes the career Custom. */
import { describe, expect, it } from "vitest";
import {
  applyPreset,
  DEFAULT_PEOPLE,
  DEFAULT_UNIVERSE,
  DIFFICULTIES,
  difficultyOf,
  difficultyOfState,
  newGame,
  PRESETS,
  settingsLine,
  type UniverseSettings,
} from "../src/sim";

describe("difficulty presets (AW-313)", () => {
  it("starts a new game at Commander, the default: every rule at Normal", () => {
    expect(difficultyOf({ ...DEFAULT_UNIVERSE, ...DEFAULT_PEOPLE })).toBe("commander");
    expect(difficultyOfState(newGame({ seed: 42 }))).toBe("commander");
  });

  it("each rank is its own set of rules, and reads back as itself", () => {
    const seen = new Set<string>();
    for (const d of DIFFICULTIES) {
      const { universe, people } = applyPreset(d, DEFAULT_UNIVERSE);
      expect(difficultyOf({ ...universe, ...people })).toBe(d);
      seen.add(JSON.stringify(PRESETS[d]));
    }
    expect(seen.size).toBe(DIFFICULTIES.length);
  });

  it("runs from easy to brutal", () => {
    expect(PRESETS.ensign).toMatchObject({ ore: "plentiful", hostile: "none", pirates: "rare", pirateStrength: "easy", reliability: "unwavering" });
    expect(PRESETS.admiral).toMatchObject({ ore: "scarce", life: "scarce", hostile: "plentiful", pirates: "frequent", pirateStrength: "hard", crewXp: "slow", clanTrust: "slow", reliability: "limited" });
  });

  it("leaves stars, outposts and aliens to the player at every rank", () => {
    const mine: UniverseSettings = { ...DEFAULT_UNIVERSE, stars: 40, outposts: 6, aliens: false };
    const { universe, people } = applyPreset("admiral", mine);
    expect(universe).toMatchObject({ stars: 40, outposts: 6, aliens: false });
    expect(difficultyOf({ ...universe, ...people })).toBe("admiral");
  });

  it("is Custom once any one rule strays from the preset", () => {
    const { universe, people } = applyPreset("captain", DEFAULT_UNIVERSE);
    expect(difficultyOf({ ...universe, ...people, pirateStrength: "hard" })).toBe("custom");
    expect(difficultyOf({ ...universe, ...people, turnover: false })).toBe("custom");
    expect(difficultyOf({ ...universe, ore: "plentiful", ...people })).toBe("custom");
  });

  it("is kept with the career: the save, the report line and the hall of fame read it back", () => {
    const { universe, people } = applyPreset("admiral", DEFAULT_UNIVERSE);
    const s = newGame({ seed: 7, universe, people });
    expect(difficultyOfState(s)).toBe("admiral");
    expect(settingsLine({ ...universe, ...people })).toMatch(/^Admiral · /);
    expect(settingsLine({ ...universe, ...people, crewXp: "fast" })).toMatch(/^Custom · /);
  });
});
