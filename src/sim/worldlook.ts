/**
 * What a world's ground looks like (AW-333, AW-365): the tone of its rock, read from its deposits, and the color of
 * its plants, read from its star. Deterministic from the body (which is regenerated from the seed), so nothing here is
 * saved. The UI turns the tones into colors (src/ui/worldPalette.ts); this module only decides which tones apply.
 *
 * - Rock: the ore a world is unusually rich in, for its kind, stains its ground. Iron rusts it red, copper browns it
 *   orange, titanium darkens it to basalt, and so on. A world with no standout ore stays a plain gray.
 * - Plants: only worlds with life have them. Plants adapt to their star's light, so their color follows the star:
 *   green under yellow stars, gold to red under orange ones, violet to near-black under red dwarfs, teal under white.
 *   Each world drifts a little within its star's range.
 * - A lifeless continental or ocean world has bare mineral ground in place of plants (it keeps its seas and ice caps).
 */
import { ORE_IDS, type OreId } from "../data/commodities";
import { RESOURCE_WEIGHTS, type Body } from "./bodies";
import type { SpectralClass } from "./galaxy";
import { hashSeed } from "./rng";

/** Rock tones. "sulfur" appears only on volcanic worlds; "gray" is the neutral tone of a world with no standout ore. */
export type MineralTone = "rust" | "copper" | "ochre" | "tan" | "basalt" | "ash" | "olive" | "mauve" | "sulfur" | "gray";

/** Plant tones. */
export type FloraTone = "green" | "gold" | "rust" | "red" | "violet" | "black" | "teal";

export interface WorldLook {
  mineral: MineralTone;
  /** How strongly the mineral stains the ground, 0..1. */
  strength: number;
  /** Plant cover, or null on a world without plants. `hue` is in degrees (OKLCH), drifted a little per world. */
  flora: { tone: FloraTone; hue: number } | null;
  /** A continental or ocean world without life: bare mineral ground where plants would be. */
  bare: boolean;
}

/** Which tone each ore stains its world, and how readily it shows at the surface. */
const ORE_TONE: Record<OreId, { tone: MineralTone; show: number }> = {
  ironNickel: { tone: "rust", show: 1 },
  copper: { tone: "copper", show: 0.9 },
  titanium: { tone: "basalt", show: 0.85 },
  rareEarths: { tone: "tan", show: 0.75 },
  uranium: { tone: "ochre", show: 0.8 },
  platinum: { tone: "olive", show: 0.7 },
  waterIce: { tone: "ash", show: 0.6 },
  plicite: { tone: "mauve", show: 0.8 },
};

export const MINERAL_LABEL: Record<MineralTone, string> = {
  rust: "rust-red",
  copper: "copper-brown",
  ochre: "ochre",
  tan: "buff",
  basalt: "dark basalt",
  ash: "pale ashen",
  olive: "olive-dark",
  mauve: "mauve-tinged",
  sulfur: "sulfur-yellow",
  gray: "gray",
};

export const FLORA_LABEL: Record<FloraTone, string> = {
  green: "green",
  gold: "golden",
  rust: "rust-colored",
  red: "crimson",
  violet: "violet",
  black: "near-black",
  teal: "teal",
};

/** Center hue (OKLCH degrees) of each plant tone. */
export const FLORA_HUE: Record<FloraTone, number> = {
  green: 140,
  gold: 85,
  rust: 55,
  red: 25,
  violet: 310,
  black: 320,
  teal: 185,
};

/** The plant tones each class of star grows, with the share of worlds that get each. */
const FLORA_BY_STAR: Record<SpectralClass, readonly (readonly [FloraTone, number])[]> = {
  G: [["green", 1]],
  K: [["gold", 0.35], ["rust", 0.35], ["red", 0.3]],
  M: [["violet", 0.65], ["black", 0.35]],
  F: [["teal", 1]],
  A: [["teal", 1]],
};

/** Hue drift per world, +- degrees. */
const FLORA_DRIFT = 12;

/** A value in [0, 1) from the body's id and a tag. */
function unit(body: Body, tag: string): number {
  return hashSeed("worldlook", body.id, tag) / 4294967296;
}

/** The mineral tone of a world and how strongly it shows: the ore most over-represented for its kind, weighted by how visible it is. */
export function mineralTone(body: Body): { mineral: MineralTone; strength: number } {
  const weights = RESOURCE_WEIGHTS[body.kind];
  let best: OreId | null = null;
  let bestScore = 0;
  for (const id of ORE_IDS) {
    const have = body.resources[id] ?? 0;
    const expect = weights[id] ?? 0;
    if (have <= 0) continue;
    // How rich the world is in this ore against what its kind usually holds (0.3..1.4, 2.8 for a bonanza), or for ore
    // its kind doesn't usually carry (set by hand on home worlds), against a modest baseline.
    const score = (have / (expect > 0 ? Math.max(0.05, expect) : 0.25)) * ORE_TONE[id].show;
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  if (body.kind === "volcanic") {
    // Volcanic ground is sulfur-crusted unless one ore clearly stands out.
    const sulfur = 0.9 + unit(body, "sulfur") * 0.4;
    if (sulfur >= bestScore) return { mineral: "sulfur", strength: 0.7 };
  }
  if (!best || bestScore < 0.45) return { mineral: "gray", strength: 0.5 };
  return { mineral: ORE_TONE[best].tone, strength: Math.min(1, Math.max(0.35, (bestScore - 0.3) / 0.9)) };
}

/** The plant tone of a living world, from its star (G by default, for bodies made before stars were recorded). */
export function floraTone(body: Body): { tone: FloraTone; hue: number } {
  const options = FLORA_BY_STAR[body.star ?? "G"];
  let roll = unit(body, "flora");
  let tone = options[0]?.[0] ?? "green";
  for (const [t, share] of options) {
    tone = t;
    roll -= share;
    if (roll < 0) break;
  }
  const hue = FLORA_HUE[tone] + (unit(body, "drift") * 2 - 1) * FLORA_DRIFT;
  return { tone, hue: Math.round(hue) };
}

/** Kinds whose plains carry plants when the world has life. */
function plantKind(body: Body): boolean {
  return body.kind === "terrestrial" || body.kind === "ocean";
}

export function worldLook(body: Body): WorldLook {
  const { mineral, strength } = mineralTone(body);
  const plants = plantKind(body) && body.life;
  return {
    mineral,
    strength: Math.round(strength * 100) / 100,
    flora: plants ? floraTone(body) : null,
    bare: plantKind(body) && !body.life,
  };
}

/** A short line about the world's ground for its details panel, e.g. "Violet plant cover on rust-red rock". Null for giants. */
export function groundText(body: Body): string | null {
  if (body.kind === "gasGiant" || body.kind === "iceGiant") return null;
  const look = worldLook(body);
  const rock = MINERAL_LABEL[look.mineral];
  if (look.flora) {
    const plants = FLORA_LABEL[look.flora.tone];
    return `${plants[0]?.toUpperCase()}${plants.slice(1)} plant cover on ${rock} rock`;
  }
  if (body.kind === "ice") return `Ice over ${rock} rock`;
  if (body.kind === "desert") return `Sand over ${rock} rock`;
  if (look.bare) return `Bare ${rock} ground, no plant life`;
  return `${rock[0]?.toUpperCase()}${rock.slice(1)} ground`;
}
