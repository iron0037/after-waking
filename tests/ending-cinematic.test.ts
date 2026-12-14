/** AW-277: the endings' cinematics: every panel has its art and voice, and the Return's coda follows the clues. */
import { describe, expect, it } from "vitest";
import awaken from "../src/data/ending-awaken.json";
import script from "../src/data/ending-return.json";
import infamy from "../src/data/ending-infamy.json";
import newhome from "../src/data/ending-newhome.json";
import shattered from "../src/data/ending-shattered.json";
import { newGame, returnCoda, type CareerReport } from "../src/sim";
import { earnedFilms, filmFor } from "../src/ui/Ending";

// What's in the cinematic's folder (Vite lists it; nothing is loaded).
const FILES = new Set(Object.keys(import.meta.glob("../public/assets/ending-return/*")).map((p) => p.split("/").pop()));
const AWAKEN_FILES = new Set(Object.keys(import.meta.glob("../public/assets/ending-awaken/*")).map((p) => p.split("/").pop()));
const INFAMY_FILES = new Set(Object.keys(import.meta.glob("../public/assets/ending-infamy/*")).map((p) => p.split("/").pop()));
const NEWHOME_FILES = new Set(Object.keys(import.meta.glob("../public/assets/ending-newhome/*")).map((p) => p.split("/").pop()));
const SHATTERED_FILES = new Set(Object.keys(import.meta.glob("../public/assets/ending-shattered/*")).map((p) => p.split("/").pop()));
const ART_FILES = new Set(Object.keys(import.meta.glob("../public/assets/*.png")).map((p) => p.split("/").pop()));
const MUSIC_FILES = new Set(Object.keys(import.meta.glob("../public/assets/music/*")).map((p) => p.split("/").pop()));
const coda = (s: (typeof script.scenes)[number]): string | undefined => ("when" in s ? s.when : undefined);

describe("the Return cinematic (AW-277)", () => {
  it("has the art and the voice for every panel", () => {
    for (const s of script.scenes) {
      expect(FILES.has(`${s.image}.png`), s.image).toBe(true);
      expect(FILES.has(`vo-${s.id}.ogg`), `vo-${s.id}`).toBe(true);
    }
  });

  it("plays one coda or the other, never both", () => {
    const plain = script.scenes.filter((s) => coda(s) !== "covenant");
    const covenant = script.scenes.filter((s) => coda(s) !== "plain");
    expect(plain.map((s) => s.id)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
    expect(covenant.map((s) => s.id)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8c", "9c"]);
  });

  it("gives the Covenant's coda to a captain with three clues", () => {
    const state = newGame({ seed: 42 });
    expect(returnCoda(state)).toBe("plain");
    state.clues = [0, 1, 2].map((i) => ({ id: `clue-${i}`, t: 0 })) as unknown as typeof state.clues;
    expect(returnCoda(state)).toBe("covenant");
  });
});

describe("the Awaken cinematic (AW-277)", () => {
  it("has the art and the voice for every panel", () => {
    for (const s of awaken.scenes) {
      expect(AWAKEN_FILES.has(`${s.image}.png`), s.image).toBe(true);
      expect(AWAKEN_FILES.has(`vo-${s.id}.ogg`), `vo-${s.id}`).toBe(true);
    }
  });

  it("ends on the choice the ending card closes with", () => {
    expect(awaken.scenes.at(-1)?.text).toBe("You could go back to sleep. Or you could start waking the others.");
  });
});

describe("watching the endings again (AW-293)", () => {
  const entry = (ending: "return" | "awaken", clues: number) => ({ report: { ending, clues } as CareerReport, finishedOn: "2026-11-23" });

  it("offers each ending's film once it's been reached, and the Covenant's cut only with 3+ clues", () => {
    expect(earnedFilms([], "")).toEqual([]);
    expect(earnedFilms([entry("return", 1)], "")).toEqual(["return"]);
    expect(earnedFilms([entry("return", 4), entry("awaken", 5)], "")).toEqual(["return", "return-covenant", "awaken"]);
  });

  it("unlocks every film with ?cinematics=all, for testing", () => {
    expect(earnedFilms([], "?cinematics=all")).toEqual(["return", "return-covenant", "awaken", "infamy", "newhome", "shattered"]);
  });
});

describe("the Infamy cinematic (AW-309)", () => {
  it("has the art and the voice for every panel, and its score", () => {
    for (const s of infamy.scenes) {
      expect(INFAMY_FILES.has(`${s.image}.png`), s.image).toBe(true);
      expect(INFAMY_FILES.has(`vo-${s.id}.ogg`), `vo-${s.id}`).toBe(true);
    }
    expect(MUSIC_FILES.has(`${infamy.score}.ogg`)).toBe(true);
  });
});

describe("the A New Home cinematic (AW-328)", () => {
  it("has the art and the voice for every panel, its score and its card", () => {
    for (const s of newhome.scenes) {
      expect(NEWHOME_FILES.has(`${s.image}.png`), s.image).toBe(true);
      expect(NEWHOME_FILES.has(`vo-${s.id}.ogg`), `vo-${s.id}`).toBe(true);
    }
    expect(MUSIC_FILES.has(`${newhome.score}.ogg`)).toBe(true);
    expect(ART_FILES.has("ending-newhome.png")).toBe(true);
  });

  it("plays when the clans move, and is offered again once reached", () => {
    expect(filmFor(newGame({ seed: 42 }), "newhome")).toBe("newhome");
    const reached = { report: { ending: "newhome" } as CareerReport, finishedOn: "2026-12-10" };
    expect(earnedFilms([reached], "")).toEqual(["newhome"]);
  });
});

describe("the Shattered Dreams cinematic (AW-315)", () => {
  it("has the art and the voice for every panel, its score and its card", () => {
    for (const s of shattered.scenes) {
      expect(SHATTERED_FILES.has(`${s.image}.png`), s.image).toBe(true);
      expect(SHATTERED_FILES.has(`vo-${s.id}.ogg`), `vo-${s.id}`).toBe(true);
    }
    expect(MUSIC_FILES.has(`${shattered.score}.ogg`)).toBe(true);
    expect(ART_FILES.has("ending-shattered.png")).toBe(true);
  });

  it("plays when the fleet reaches the Intrepid, and is offered again once reached", () => {
    expect(filmFor(newGame({ seed: 42 }), "shattered")).toBe("shattered");
    const reached = { report: { ending: "shattered" } as CareerReport, finishedOn: "2026-12-13" };
    expect(earnedFilms([reached], "")).toEqual(["shattered"]);
  });
});
