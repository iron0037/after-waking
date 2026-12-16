/**
 * Each world's own colors (AW-333): the kind's tuned palette (palette.ts) recolored by its rock and plant tones
 * (sim/worldlook.ts). Recoloring works in OKLab and keeps every color's perceived lightness, so the contrast the
 * kind palettes were tuned for (markers, vehicles, terrain against terrain) carries over to every world; only hue
 * and a capped amount of chroma change. A `WorldPalette` is plain JSON, so it can be posted to the terrain worker.
 */
import { worldLook, type Body, type BodyKind, type FloraTone, type MineralTone, type WorldLook } from "../sim";
import { BODY_COLOR, TERRAIN_COLORS } from "./palette";

export type Hex6 = readonly [string, string, string, string, string, string];

export interface WorldPalette {
  kind: BodyKind;
  /** Unique per distinct palette: the cache key for recolored textures. */
  key: string;
  /** [plain, rough, mountain, ice, liquid, lava]; liquid is the kind's (an exotic sea's color is applied on top). */
  terrain: Hex6;
  /** Bare mineral ground where plants would be (lifeless continental and ocean worlds): plains and rough use rock textures. */
  bare: boolean;
  /** The everyday grassland leans toward this tint (RGB): olive for green plants, the matching dry tone for others. */
  steppeTint: readonly [number, number, number];
  /** The desert belt of a world with latitude climate (AW-265), in this world's rock tone. */
  arid: WorldPalette | null;
  /** The world's dot and swatch color (star map, body list, details, small orrery discs). */
  body: string;
}

// --- OKLab ------------------------------------------------------------------------------------

type Lab = [number, number, number];

function toLinear(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
function fromLinear(v: number): number {
  const c = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
  return c * 255;
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(rgb: readonly number[]): string {
  return "#" + rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");
}

export function rgbToLab([r8, g8, b8]: readonly [number, number, number]): Lab {
  const r = toLinear(r8);
  const g = toLinear(g8);
  const b = toLinear(b8);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function labToLinear([L, a, b]: Lab): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** Lab to RGB, pulling chroma in (same lightness and hue) until the color fits the screen's gamut. */
export function labToRgb(lab: Lab): [number, number, number] {
  let [L, a, b] = lab;
  for (let i = 0; i < 24; i++) {
    const lin = labToLinear([L, a, b]);
    if (lin.every((v) => v >= -0.0005 && v <= 1.0005)) break;
    a *= 0.9;
    b *= 0.9;
  }
  return labToLinear([L, a, b]).map((v) => fromLinear(Math.min(1, Math.max(0, v)))) as [number, number, number];
}

export function labToHex(lab: Lab): string {
  return rgbToHex(labToRgb(lab));
}
export function hexToLab(hex: string): Lab {
  return rgbToLab(hexToRgb(hex));
}

/** OKLab color distance (about 0.02 is a just-visible step). */
export function labDistance(a: Lab, b: Lab): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

// --- tones ---------------------------------------------------------------------------------------

/** Each rock tone as an OKLCH hue (degrees), a chroma, and a lightness factor (basalt darkens, ash pales). */
const MINERAL: Record<MineralTone, { h: number; c: number; l: number }> = {
  rust: { h: 46, c: 0.07, l: 0.93 },
  copper: { h: 58, c: 0.075, l: 1 },
  ochre: { h: 78, c: 0.075, l: 1.02 },
  tan: { h: 72, c: 0.04, l: 1.03 },
  basalt: { h: 250, c: 0.012, l: 0.86 },
  ash: { h: 240, c: 0.014, l: 1.07 },
  olive: { h: 115, c: 0.04, l: 0.95 },
  mauve: { h: 350, c: 0.04, l: 1 },
  sulfur: { h: 98, c: 0.085, l: 1.04 },
  gray: { h: 70, c: 0.012, l: 1 },
};

/** How far each kind's ground moves toward its rock tone (at full strength); mountains on living worlds get LIVING_ROCK. */
const ROCK_MIX: Record<BodyKind, number> = {
  asteroid: 0.85,
  barren: 0.85,
  desert: 0.5,
  terrestrial: 0.8,
  ocean: 0.8,
  ice: 0.55,
  hothouse: 0.4,
  volcanic: 0.6,
  gasGiant: 0,
  iceGiant: 0,
};
const LIVING_ROCK = 0.45;
/** Mountains take a little less of the tone than lower ground, so ranges stay apart from the plains. */
const MOUNTAIN_MIX = 0.75;
/**
 * Plant chroma cap and lightness factor per tone. Green keeps the chroma the kind palettes were tuned with; reds and
 * violets are duller and darker so they stay clear of the danger and Covenant markers, and near-black is darkest.
 */
const FLORA_TONE: Record<FloraTone, { c: number; l: number }> = {
  green: { c: 0.1, l: 1 },
  gold: { c: 0.085, l: 1 },
  rust: { c: 0.075, l: 0.93 },
  red: { c: 0.06, l: 0.84 },
  violet: { c: 0.06, l: 0.84 },
  black: { c: 0.035, l: 0.74 },
  teal: { c: 0.06, l: 0.95 },
};

/** The ground of a lifeless continental or ocean world before its rock tone: dust, rubble and rock (darker than barren worlds', so it reads as a wetter world). */
const BARE_GROUND = ["#8f8572", "#766d5d", "#57514a"] as const;
const BARE_BODY = "#a1957f";

/** `hex` moved `mix` of the way toward a hue and chroma, keeping its lightness (times `lmul`). */
function retint(hex: string, h: number, c: number, mix: number, lmul = 1): string {
  const [L, a, b] = hexToLab(hex);
  const rad = (h * Math.PI) / 180;
  const ta = c * Math.cos(rad);
  const tb = c * Math.sin(rad);
  return labToHex([L * (1 + (lmul - 1) * mix), a + (ta - a) * mix, b + (tb - b) * mix]);
}

function rock(hex: string, look: WorldLook, mix: number): string {
  const t = MINERAL[look.mineral];
  return retint(hex, t.h, t.c, mix * look.strength, t.l);
}

/** A plant color: the kind's own green's lightness and chroma, at the plant hue, capped and darkened per tone (FLORA_TONE). */
function plant(hex: string, look: WorldLook): string {
  const flora = look.flora;
  if (!flora) return hex;
  const [L, a, b] = hexToLab(hex);
  const tone = FLORA_TONE[flora.tone];
  return retint(labToHex([L * tone.l, a, b]), flora.hue, Math.min(tone.c, Math.hypot(a, b)), 1);
}

function keyOf(kind: BodyKind, look: WorldLook): string {
  return `${kind}|${look.mineral}:${look.strength}|${look.flora ? `${look.flora.tone}:${look.flora.hue}` : look.bare ? "bare" : "-"}`;
}

/** A palette for a world of `kind` with `look`. */
export function paletteFor(kind: BodyKind, look: WorldLook, climateBands = false): WorldPalette {
  const base = TERRAIN_COLORS[kind];
  const mix = ROCK_MIX[kind];
  const giant = kind === "gasGiant" || kind === "iceGiant";
  const terrain: string[] = [...base];
  let body = BODY_COLOR[kind];
  let steppeTint: readonly [number, number, number] = [150, 156, 92];
  if (!giant) {
    if (look.flora) {
      terrain[0] = plant(base[0], look);
      terrain[1] = plant(base[1], look);
      // Mountains take the rock tone, but stay near-neutral where it would match the plants (rust plants on rust rock).
      const gap = Math.abs(((look.flora.hue - MINERAL[look.mineral].h + 540) % 360) - 180);
      terrain[2] = rock(base[2], look, gap < 45 ? LIVING_ROCK * 0.2 : LIVING_ROCK);
      if (kind === "terrestrial") body = plant(BODY_COLOR.terrestrial, look);
      steppeTint = hexToRgb(plant("#969c5c", look));
    } else if (look.bare) {
      terrain[0] = rock(BARE_GROUND[0], look, mix);
      terrain[1] = rock(BARE_GROUND[1], look, mix);
      terrain[2] = rock(BARE_GROUND[2], look, mix * MOUNTAIN_MIX);
      if (kind === "terrestrial") body = rock(BARE_BODY, look, mix);
    } else if (kind === "ice") {
      // Only the rock between the sheets takes the tone.
      terrain[1] = rock(base[1], look, mix);
      terrain[2] = rock(base[2], look, mix * MOUNTAIN_MIX);
    } else {
      terrain[0] = rock(base[0], look, mix);
      terrain[1] = rock(base[1], look, mix);
      terrain[2] = rock(base[2], look, mix * MOUNTAIN_MIX);
      if (kind !== "hothouse") body = rock(BODY_COLOR[kind], look, mix);
    }
  }
  const arid =
    climateBands && kind === "terrestrial" ? paletteFor("desert", { ...look, flora: null, bare: false }) : null;
  return {
    kind,
    key: keyOf(kind, look),
    terrain: terrain as unknown as Hex6,
    bare: look.bare,
    steppeTint,
    arid,
    body,
  };
}

const cache = new WeakMap<Body, WorldPalette>();

/** The world's palette (cached per body object). */
export function worldPalette(body: Body): WorldPalette {
  let pal = cache.get(body);
  if (!pal) {
    pal = paletteFor(body.kind, worldLook(body), !!body.climateBands);
    cache.set(body, pal);
  }
  return pal;
}

/** The world's dot and swatch color. */
export function bodyColor(body: Body): string {
  return worldPalette(body).body;
}
