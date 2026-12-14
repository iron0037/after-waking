/** AW-332, AW-315: every Shipyard upgrade has its sprite, and the strip-fleet's art is in place. */
import { describe, expect, it } from "vitest";
import sheet from "../src/data/equipment-sprites.json";
import { UPGRADES } from "../src/data/ship";

const ART = new Set(Object.keys(import.meta.glob("../public/assets/**/*.{png,webp}")).map((p) => p.replace("../public/assets/", "")));

describe("equipment sprites (AW-332)", () => {
  it("has a cell inside the atlas for every upgrade still sold, and no two share one", () => {
    const cells = sheet.sprites as unknown as Record<string, [number, number]>;
    for (const u of UPGRADES.filter((x) => !x.retired)) {
      const c = cells[u.id];
      expect(c, u.id).toBeDefined();
      expect((c![0] + 1) * sheet.cell).toBeLessThanOrEqual(sheet.width);
      expect((c![1] + 1) * sheet.cell).toBeLessThanOrEqual(sheet.height);
    }
    expect(new Set(Object.values(cells).map(String)).size).toBe(Object.keys(cells).length);
    expect(ART.has("equipment/atlas.webp")).toBe(true);
  });
});

describe("the strip-fleet's art (AW-315)", () => {
  it("is all there", () => {
    for (const f of ["strip-reaver.png", "strip-scout.png", "strip-reaver-top.png", "strip-scout-top.png", "ending-shattered.png"]) expect(ART.has(f), f).toBe(true);
  });
});
