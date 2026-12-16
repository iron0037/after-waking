/**
 * Seamless terrain textures for the surface map (public/assets/terrain/atlas.webp: a 4x4 grid of 192 px tiles, each with an 8 px wrapped margin,
 * generated with Stable Diffusion + the pixel-art LoRA and tiled with the "tiling" option; see docs/art_pipeline.md).
 *
 * One texture set serves every world: each (body kind, terrain) pair picks a texture and recolours it so its
 * average color is the world's palette color (`WorldPalette`, worldPalette.ts: the kind's colors in the world's own rock and plant tones, AW-333). The result keeps the texture's detail and
 * its color variation around the mean. Lava is used as painted. Until the atlas has loaded (or if it fails)
 * `tintedTexture` returns null and the map falls back to flat palette colors.
 *
 * Three terrains get more than a plain recolor (see terrainImage.ts):
 *  - plains on living temperate worlds blend quiet steppe with lush meadow near the water (`lushRule`);
 *  - liquid is shaded by depth, darker offshore (`liquidRule`, `depthGradient`), over a nearly flat water tile;
 *  - ice and snow are toned down (darker, greyer, low contrast) so markers read against them.
 */
import type { BodyKind } from "../../../sim";
import { Terrain } from "../../../sim";
import { SEAS, type SeaKind } from "../../../data/seas";
import type { WorldPalette } from "../../worldPalette";

/** Edge length of one tile in the atlas, in pixels. */
export const TEX = 192;
/** HEX pixels per texture pixel when the map is painted (above 1 stretches the texture, so its detail reads at the default zoom). */
export const TEX_SCALE = 1.5;
const COLS = 4;
/** Each tile sits in the atlas with PAD pixels of its own wrapped edge around it, so lossy compression never bleeds a neighbor's color in. */
const PAD = 8;
const CELL = TEX + 2 * PAD;

/**
 * Atlas order, row by row. "steppe" is the quiet everyday grassland, "grass" the lush meadow (verdant ground only),
 * "frost" a soft, low-contrast snow and ice, and "water" a calm, flat sheet that depth shading is laid over.
 */
const NAMES = [
  "grass", "steppe", "shrub", "hardpan",
  "dust", "frost", "rubble", "rock",
  "basalt", "sand", "water", "lava",
  "scree", "peaks",
] as const;
type TexName = (typeof NAMES)[number];

/** Which texture each terrain uses on each kind of world: [plain, rough, mountain, ice, liquid, lava]. */
const TEXTURE_FOR: Record<BodyKind, readonly [TexName, TexName, TexName, TexName, TexName, TexName]> = {
  asteroid: ["dust", "rubble", "rock", "frost", "water", "lava"],
  barren: ["dust", "rubble", "rock", "frost", "water", "lava"],
  desert: ["sand", "hardpan", "rock", "frost", "water", "lava"],
  terrestrial: ["steppe", "shrub", "rock", "frost", "water", "lava"],
  ocean: ["steppe", "shrub", "rock", "frost", "water", "lava"],
  ice: ["frost", "scree", "peaks", "frost", "water", "lava"],
  hothouse: ["sand", "hardpan", "rock", "frost", "water", "lava"],
  volcanic: ["dust", "basalt", "basalt", "frost", "water", "lava"],
  gasGiant: ["dust", "rubble", "rock", "frost", "water", "lava"],
  iceGiant: ["dust", "rubble", "rock", "frost", "water", "lava"],
};

/** A lifeless continental or ocean world's ground: bare dust and rubble where plants would be (AW-365). */
const BARE_TEXTURES = ["dust", "rubble", "rock", "frost", "water", "lava"] as const;

function textureName(pal: WorldPalette, terrain: number): TexName | undefined {
  return (pal.bare ? BARE_TEXTURES : TEXTURE_FOR[pal.kind])[terrain];
}

/** How much of the texture's contrast to keep, per terrain (bright palettes clip if pushed). */
const AMOUNT: readonly number[] = [0.75, 0.75, 0.8, 0.22, 0.5, 1];
/** Ordinary plains on worlds that use the steppe tile: a flat few-tone meadow (its own contrast is already low), so ground cover doesn't shout. */
const STEPPE_AMOUNT = 1;
/** Shrubland keeps a bit less of its (very leafy) contrast than rock and rubble do. */
const SHRUB_AMOUNT = 0.6;
/** The ice worlds' own rock tiles: frozen scree on rough ground, snow-capped ranges on mountains. */
const SCREE_AMOUNT = 0.5;
const PEAKS_AMOUNT = 0.6;
/* Steppe leans toward the palette's `steppeTint` (a dry olive for green plants), so it reads apart from the lush meadow. */
/** The lush meadow tile is toned down from the full-strength grass the first pass painted everywhere. */
const LUSH_AMOUNT = 0.55;
/** Share of its color that grassland gives up toward gray (steppe, then meadow), so it sits back on the map. */
const STEPPE_DESAT = 0.12;
const LUSH_DESAT = 0.1;
/** Ice and snow are painted darker and greyer than their palette color (ice worlds most), so markers stand out on them. */
const ICE_TONE = 0.8;
const ICE_WORLD_TONE = 0.7;
const ICE_GRAY = 0.18;
const ICE_ROCK_TONE = 0.8;
const ICE_ROCK_GRAY = 0.35;
/** How much of the water tile's speckle shows (it is mostly flat). */
const WATER_DETAIL = 0.12;

/** Decoded texture: RGB bytes, TEX x TEX, plus the mean color. */
interface Decoded {
  rgb: Uint8ClampedArray;
  mean: [number, number, number];
}

let atlas: Decoded[] | null = null;
let loading = false;
const tinted = new Map<string, Uint8ClampedArray>();
let detail: Float32Array | null = null;

let enabled = true;

/** Turns the textures off (flat palette colors) or back on; affects images built afterwards. */
export function setTexturesEnabled(on: boolean): void {
  enabled = on;
}

/** True once the atlas is decoded and `tintedTexture` can return textures. */
export function texturesReady(): boolean {
  return atlas !== null && enabled;
}

/** Where the atlas image lives, relative to the page. */
export const ATLAS_PATH = "./assets/terrain/atlas.webp";

/**
 * Cuts the decoded atlas (RGBA pixels, `width` wide) into its textures. DOM-free: the main thread feeds it from an
 * Image + canvas, and the terrain worker from an ImageBitmap + OffscreenCanvas. Returns false if the atlas is too small.
 */
export function setAtlasPixels(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): boolean {
  const rows = Math.ceil(NAMES.length / COLS);
  if (width < COLS * CELL || height < rows * CELL) return false;
  const out: Decoded[] = [];
  for (let n = 0; n < NAMES.length; n++) {
    const ox = (n % COLS) * CELL + PAD;
    const oy = Math.floor(n / COLS) * CELL + PAD;
    const rgb = new Uint8ClampedArray(TEX * TEX * 3);
    const sum = [0, 0, 0];
    let j = 0;
    for (let y = 0; y < TEX; y++) {
      let i = ((oy + y) * width + ox) * 4;
      for (let x = 0; x < TEX; x++, i += 4, j += 3) {
        for (let c = 0; c < 3; c++) {
          const v = rgba[i + c] as number;
          rgb[j + c] = v;
          sum[c] = (sum[c] as number) + v;
        }
      }
    }
    const px = TEX * TEX;
    out.push({ rgb, mean: [(sum[0] as number) / px, (sum[1] as number) / px, (sum[2] as number) / px] });
  }
  atlas = out;
  tinted.clear();
  detail = null;
  return true;
}

/** Starts loading the atlas (once). Safe to call anywhere; does nothing outside a browser. */
export function loadTextures(): void {
  if (atlas || loading || typeof Image === "undefined" || typeof document === "undefined") return;
  loading = true;
  const img = new Image();
  img.onload = () => {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      setAtlasPixels(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    } catch {
      // Stay on flat colors.
    }
  };
  img.onerror = () => {
    loading = false;
  };
  img.src = ATLAS_PATH;
}

/**
 * Worker-side atlas load: fetch `url`, decode with createImageBitmap, read the pixels from an OffscreenCanvas and
 * hand them to `setAtlasPixels`. Resolves true if the textures are ready afterwards.
 */
export async function loadTexturesOffscreen(url: string): Promise<boolean> {
  if (atlas) return true;
  try {
    const blob = await (await fetch(url)).blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return false;
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
    return setAtlasPixels(data, bitmap.width, bitmap.height);
  } catch {
    return false;
  }
}

function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** The hex color of a world's terrain; liquid is the sea's own color on a world with an exotic sea (AW-189). */
export function terrainHex(world: WorldPalette, terrain: number, sea?: SeaKind): string {
  if (sea && terrain === Terrain.liquid) return SEAS[sea].color;
  return world.terrain[terrain] as string;
}

/** The palette color a terrain is recoloured to (ice and snow are pulled toward a darker blue-gray). */
function paletteColor(world: WorldPalette, terrain: number, sea?: SeaKind): [number, number, number] {
  const kind = world.kind;
  const pal = parseHex(terrainHex(world, terrain, sea));
  if (kind === "ice" && terrain !== Terrain.ice && terrain !== Terrain.lava && terrain !== Terrain.liquid) {
    // The bare ground between the sheets: greyer and darker than the palette's blue, mountains most.
    return desaturate(pal, ICE_ROCK_GRAY).map((v) => v * ICE_ROCK_TONE * (terrain === Terrain.mountain ? 0.9 : 1)) as [number, number, number];
  }
  if (terrain !== Terrain.ice) return pal;
  const tone = kind === "ice" ? ICE_WORLD_TONE : ICE_TONE;
  const lum = 0.3 * pal[0] + 0.59 * pal[1] + 0.11 * pal[2];
  return pal.map((v) => (v + (lum - v) * ICE_GRAY) * tone) as [number, number, number];
}

function desaturate(pal: readonly [number, number, number], by: number): [number, number, number] {
  const lum = 0.3 * pal[0] + 0.59 * pal[1] + 0.11 * pal[2];
  return pal.map((v) => v + (lum - v) * by) as [number, number, number];
}

/** `tex` recoloured so its mean is `pal`, keeping `amount` of its contrast. */
function recolor(tex: Decoded, pal: readonly [number, number, number], amount: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(TEX * TEX * 3);
  for (let i = 0; i < out.length; i += 3) {
    for (let c = 0; c < 3; c++) {
      const ratio = (tex.rgb[i + c] as number) / Math.max(8, tex.mean[c] as number);
      out[i + c] = (pal[c] as number) * (1 + amount * (ratio - 1));
    }
  }
  return out;
}

function texture(name: TexName): Decoded | null {
  return atlas?.[NAMES.indexOf(name)] ?? null;
}

/**
 * The texture for `terrain` on a `kind` world, recoloured to the palette (RGB bytes, TEX x TEX, wrapping),
 * or null if textures aren't available. (Liquid comes back at its mid-depth color; the map shades it by depth
 * with `depthGradient` and `waterDetail` instead.)
 */
export function tintedTexture(world: WorldPalette, terrain: number, sea?: SeaKind): Uint8ClampedArray | null {
  if (!atlas || !enabled) return null;
  const key = `${world.key}:${terrain}${sea && terrain === Terrain.liquid ? ":" + sea : ""}`;
  const hit = tinted.get(key);
  if (hit) return hit;
  const name = textureName(world, terrain);
  if (name === undefined) return null;
  const tex = texture(name);
  if (!tex) return null;
  let out: Uint8ClampedArray;
  if (terrain === Terrain.lava) {
    out = new Uint8ClampedArray(tex.rgb); // painted colors as they are
  } else {
    const amount = name === "steppe" ? STEPPE_AMOUNT : name === "shrub" ? SHRUB_AMOUNT : name === "scree" ? SCREE_AMOUNT : name === "peaks" ? PEAKS_AMOUNT : (AMOUNT[terrain] ?? 1);
    let pal = paletteColor(world, terrain, sea);
    if (name === "steppe") {
      pal = pal.map((v, c) => (v + ((world.steppeTint[c] as number) - v) * 0.3) * 0.95) as [number, number, number];
      pal = desaturate(pal, STEPPE_DESAT);
    }
    out = recolor(tex, pal, amount);
  }
  tinted.set(key, out);
  return out;
}

/** Where verdant ground is, in elevation above the local sea level: at or below `from` fully lush, at or above `to` not at all. */
export interface LushRule {
  from: number;
  to: number;
}

/**
 * Which plains are lush meadow rather than ordinary steppe, or null if the world has none. Living worlds with a
 * temperate climate are verdant where the ground lies low, near their water (the elevation is the sim's, so it
 * follows coasts and lake shores); ocean-world islands are lush throughout. Everything else stays quiet.
 */
export function lushRule(body: { kind: BodyKind; life: boolean; tempC: number }): LushRule | null {
  if (!body.life || body.tempC < -2 || body.tempC > 60) return null;
  if (body.kind === "ocean") return { from: 9, to: 10 };
  if (body.kind === "terrestrial") return { from: 0.02, to: 0.09 };
  return null;
}

/** The lush meadow tile recoloured for a world's plains (null until textures are ready). */
export function lushTexture(world: WorldPalette): Uint8ClampedArray | null {
  if (!atlas || !enabled) return null;
  const key = `${world.key}:lush`;
  const hit = tinted.get(key);
  if (hit) return hit;
  const tex = texture("grass");
  if (!tex) return null;
  const out = recolor(tex, desaturate(paletteColor(world, Terrain.plain), LUSH_DESAT), LUSH_AMOUNT);
  tinted.set(key, out);
  return out;
}

/** How a kind of world's liquid deepens: depth is `(level - elevation) / range`, clamped to 0..1. */
export interface LiquidRule {
  /** The liquid line where the map can't find a shore to read it from (`classify` in sim/surface.ts; it drifts by up to +-0.15 around this). */
  level: number;
  /** Elevation below the liquid line at which the liquid is at its deepest. */
  range: number;
}

export function liquidRule(kind: BodyKind, sea?: SeaKind): LiquidRule {
  if (sea) return { level: 0.34, range: 0.13 }; // exotic seas sit in the lowlands (EXOTIC_SEA_LEVEL in sim/surface.ts)
  if (kind === "ocean") return { level: 0.6, range: 0.3 };
  if (kind === "terrestrial") return { level: 0.32, range: 0.13 };
  return { level: 0.4, range: 0.2 };
}

/** Number of steps in a depth gradient. */
export const DEPTH_STEPS = 12;

/**
 * The liquid's color at each depth, shallow (step 0) to deep, as RGB triples: the palette color in between,
 * lightened toward the shore and darkened to a deep tone offshore. It works from the body kind's liquid color,
 * so methane and acid seas deepen the same way water does.
 */
export function depthGradient(world: WorldPalette, sea?: SeaKind): Float32Array {
  const pal = parseHex(terrainHex(world, Terrain.liquid, sea));
  const out = new Float32Array(DEPTH_STEPS * 3);
  for (let k = 0; k < DEPTH_STEPS; k++) {
    const d = k / (DEPTH_STEPS - 1);
    for (let c = 0; c < 3; c++) {
      const v = pal[c] as number;
      const shallow = v + (255 - v) * (sea ? 0.08 : 0.2); // exotic seas stay dark and still, even at the shore
      const mid = v * (sea ? 0.74 : 0.92); // darker than the land beside it, so a yellow acid sea reads against yellow ground
      const deep = v * 0.33;
      out[k * 3 + c] = d < 0.35 ? shallow + (mid - shallow) * (d / 0.35) : mid + (deep - mid) * ((d - 0.35) / 0.65);
    }
  }
  return out;
}

/**
 * The calm-water tile as brightness factors around 1 (TEX x TEX, wrapping): a faint, non-directional speckle
 * to lay over the depth color. Null until textures are ready.
 */
export function waterDetail(): Float32Array | null {
  if (!atlas || !enabled) return null;
  if (detail) return detail;
  const tex = texture("water");
  if (!tex) return null;
  const lum = new Float32Array(TEX * TEX);
  let mean = 0;
  for (let i = 0; i < lum.length; i++) {
    const v = 0.3 * (tex.rgb[i * 3] as number) + 0.59 * (tex.rgb[i * 3 + 1] as number) + 0.11 * (tex.rgb[i * 3 + 2] as number);
    lum[i] = v;
    mean += v;
  }
  mean = Math.max(8, mean / lum.length);
  for (let i = 0; i < lum.length; i++) lum[i] = 1 + WATER_DETAIL * ((lum[i] as number) / mean - 1);
  detail = lum;
  return lum;
}

const swatches = new Map<string, string>();

/**
 * A small sample of the textured terrain as a data URL, for the map legend; null until the
 * textures load (the legend falls back to the flat palette color).
 */
export function terrainSwatch(world: WorldPalette, terrain: number, size = 28, sea?: SeaKind): string | null {
  const key = `${world.key}:${terrain}:${size}${sea && terrain === Terrain.liquid ? ":" + sea : ""}`;
  const hit = swatches.get(key);
  if (hit) return hit;
  const tex = tintedTexture(world, terrain, sea);
  if (!tex || typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  // Sample at the map's own scale (one texel per TEX_SCALE pixels) from the middle of the tile.
  const x0 = Math.floor(TEX / 2 - (size / 2) / TEX_SCALE);
  const y0 = x0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tx = (x0 + Math.floor(x / TEX_SCALE)) % TEX;
      const ty = (y0 + Math.floor(y / TEX_SCALE)) % TEX;
      const s = (ty * TEX + tx) * 3;
      const d = (y * size + x) * 4;
      img.data[d] = tex[s] as number;
      img.data[d + 1] = tex[s + 1] as number;
      img.data[d + 2] = tex[s + 2] as number;
      img.data[d + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL();
  swatches.set(key, url);
  return url;
}
