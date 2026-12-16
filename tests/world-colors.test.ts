/**
 * Per-world colors (AW-333, AW-365): lifeless worlds are bare, plants follow the star, rock follows the deposits, and
 * no palette makes the map's markers or terrain harder to read than the tuned kind palettes already are.
 */
import { describe, expect, it } from "vitest";
import { FLORA_HUE, World, groundText, worldLook, type Body, type BodyKind, type FloraTone, type MineralTone, type WorldLook } from "../src/sim";
import { TERRAIN_COLORS, UI } from "../src/ui/palette";
import { hexToLab, labDistance, paletteFor, worldPalette } from "../src/ui/worldPalette";

function bodies(seeds: number[]): Body[] {
  const out: Body[] = [];
  for (const seed of seeds) {
    const w = new World(seed);
    for (const s of w.galaxy.systems) out.push(...w.system(s.id).bodies);
  }
  return out;
}

const ALL = bodies([1, 2, 3, 4]);

describe("world look", () => {
  it("gives lifeless continental and ocean worlds bare ground, and living ones plants", () => {
    const wet = ALL.filter((b) => b.kind === "terrestrial" || b.kind === "ocean");
    expect(wet.some((b) => b.life)).toBe(true);
    expect(wet.some((b) => !b.life)).toBe(true);
    for (const b of wet) {
      const look = worldLook(b);
      expect(look.bare).toBe(!b.life);
      expect(look.flora !== null).toBe(b.life);
    }
    for (const b of ALL.filter((b) => b.kind !== "terrestrial" && b.kind !== "ocean")) expect(worldLook(b).flora).toBeNull();
  });

  it("colors plants by the star: green under yellow stars, violet or black under red dwarfs", () => {
    const allowed: Record<string, FloraTone[]> = { G: ["green"], K: ["gold", "rust", "red"], M: ["violet", "black"], F: ["teal"], A: ["teal"] };
    for (const b of ALL) {
      const flora = worldLook(b).flora;
      if (!flora) continue;
      expect(allowed[b.star ?? "G"]).toContain(flora.tone);
      expect(Math.abs(flora.hue - FLORA_HUE[flora.tone])).toBeLessThanOrEqual(12);
    }
  });

  it("stains the rock by the ore the world is richest in, and is deterministic", () => {
    const tones = new Set(ALL.filter((b) => b.kind === "barren").map((b) => worldLook(b).mineral));
    expect(tones.size).toBeGreaterThanOrEqual(4);
    const again = bodies([1]);
    for (const b of again.slice(0, 50)) {
      const same = ALL.find((x) => x.id === b.id);
      expect(same && worldLook(same)).toEqual(worldLook(b));
    }
    const rich = ALL.find((b) => b.kind === "barren" && (b.resources.ironNickel ?? 0) >= 1.05 && worldLook(b).mineral === "rust");
    expect(rich).toBeDefined();
  });

  it("describes the ground in words", () => {
    const lifeless = ALL.find((b) => b.kind === "terrestrial" && !b.life);
    const living = ALL.find((b) => b.kind === "terrestrial" && b.life);
    expect(lifeless && groundText(lifeless)).toMatch(/no plant life/);
    expect(living && groundText(living)).toMatch(/plant cover/);
  });

  it("paints no lifeless continental world green", () => {
    for (const b of ALL.filter((b) => (b.kind === "terrestrial" || b.kind === "ocean") && !b.life)) {
      for (const hex of worldPalette(b).terrain.slice(0, 2)) {
        const [, a, bb] = hexToLab(hex);
        // OKLab green is negative a; bare ground sits on the warm or neutral side.
        expect(a).toBeGreaterThan(-0.015);
        void bb;
      }
    }
  });
});

describe("palette readability", () => {
  const KINDS: BodyKind[] = ["asteroid", "barren", "desert", "terrestrial", "ocean", "ice", "hothouse", "volcanic"];
  const TONES: MineralTone[] = ["rust", "copper", "ochre", "tan", "basalt", "ash", "olive", "mauve", "sulfur", "gray"];
  const FLORA: FloraTone[] = ["green", "gold", "rust", "red", "violet", "black", "teal"];
  const MARKERS = [UI.ship, UI.accent, UI.good, UI.danger, UI.cyan, UI.outpost, UI.covenant, UI.intrepid];

  function looks(kind: BodyKind): WorldLook[] {
    const out: WorldLook[] = [];
    for (const mineral of TONES) {
      for (const strength of [0.35, 1]) {
        if (kind === "terrestrial" || kind === "ocean") {
          for (const tone of FLORA) for (const dh of [-12, 12]) out.push({ mineral, strength, flora: { tone, hue: FLORA_HUE[tone] + dh }, bare: false });
          out.push({ mineral, strength, flora: null, bare: true });
        } else out.push({ mineral, strength, flora: null, bare: false });
      }
    }
    return out;
  }
  /** Closest any marker comes to the plain, rough or mountain color. */
  const markerGap = (terrain: readonly string[]) =>
    Math.min(...MARKERS.flatMap((m) => terrain.slice(0, 3).map((t) => labDistance(hexToLab(m), hexToLab(t)))));

  it("keeps every marker at least as clear of the ground as the tuned kind palette does", () => {
    for (const kind of KINDS) {
      const floor = Math.min(0.1, markerGap(TERRAIN_COLORS[kind])) - 0.01;
      for (const look of looks(kind)) expect(markerGap(paletteFor(kind, look).terrain), `${kind} ${JSON.stringify(look)}`).toBeGreaterThanOrEqual(floor);
    }
  });

  it("keeps plains, rough ground, mountains, ice and seas apart from each other", () => {
    const PAIRS = [[0, 1], [0, 2], [1, 2], [0, 3], [0, 4], [1, 4], [2, 3]] as const;
    for (const kind of KINDS) {
      const base = TERRAIN_COLORS[kind].map(hexToLab);
      for (const look of looks(kind)) {
        const pal = paletteFor(kind, look).terrain.map(hexToLab);
        for (const [i, j] of PAIRS) {
          const was = labDistance(base[i]!, base[j]!);
          expect(labDistance(pal[i]!, pal[j]!), `${kind} ${i}/${j} ${JSON.stringify(look)}`).toBeGreaterThanOrEqual(Math.min(0.04, was * 0.6));
        }
      }
    }
  });

  it("keeps each color's lightness close to the tuned palette's", () => {
    for (const kind of KINDS) {
      for (const look of looks(kind)) {
        if (look.bare) continue; // bare ground has its own base colors
        const pal = paletteFor(kind, look).terrain;
        for (let t = 0; t < 3; t++) {
          const was = hexToLab(TERRAIN_COLORS[kind][t]!)[0];
          expect(Math.abs(hexToLab(pal[t]!)[0] - was), `${kind} ${t} ${JSON.stringify(look)}`).toBeLessThanOrEqual(was * 0.27);
        }
      }
    }
  });
});
