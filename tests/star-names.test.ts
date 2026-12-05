/** AW-321: every star has a name; the uncharted ones keep their catalog numbers beside it. */
import { describe, expect, it } from "vitest";
import { DEFAULT_UNIVERSE, universeSeed, World } from "../src/sim";

describe("star names (AW-321)", () => {
  it("every star has its own name, not a catalog number, even in the biggest Verge", () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const stars of [22, 40] as const) {
        const w = new World(universeSeed(seed, { ...DEFAULT_UNIVERSE, stars }));
        const names = w.galaxy.systems.map((s) => s.name);
        expect(new Set(names).size, `seed ${seed}`).toBe(names.length);
        for (const s of w.galaxy.systems) {
          expect(s.name).not.toMatch(/^IV-\d/);
          expect(s.catalog).toMatch(/^IV-\d{4}$/);
        }
      }
    }
  });

  it("their worlds carry the name", () => {
    const w = new World(42);
    const far = w.galaxy.systems.find((s) => !s.charted)!;
    expect(w.system(far.id).bodies[0]!.name.startsWith(far.name)).toBe(true);
  });
});
