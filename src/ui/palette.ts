/** Shared colors for the maps. Kept in one place so every screen reads as one game. */
import type { BodyKind } from "../sim";

export const UI = {
  space: "#05070f",
  grid: "#16213a",
  gridBright: "#22355a",
  text: "#d7e3f4",
  muted: "#7f8fa8",
  accent: "#ffb347",
  /** Clan outposts (AW-23). */
  outpost: "#6fdccb",
  cyan: "#5fd4ff",
  good: "#7ee787",
  danger: "#ff6b6b",
  ship: "#ffe08a",
  intrepid: "#9fe8ff",
  /** The Covenant's dusty violet: dossier, errands, the ghost orbit. */
  covenant: "#b6a2e0",
} as const;

export const BODY_COLOR: Record<BodyKind, string> = {
  asteroid: "#8a7f74",
  barren: "#a39a90",
  desert: "#d9a76a",
  terrestrial: "#6fae6a",
  ocean: "#3d7fd6",
  ice: "#cfeaff",
  hothouse: "#e8c15a",
  volcanic: "#d2553b",
  gasGiant: "#d9b48a",
  iceGiant: "#7fc6e0",
};

/** The glow of each kind's air on the sunlit limb (AW-364): sky blue on living worlds, dust, sulfur haze, ash. */
export const ATMOSPHERE_COLOR: Record<BodyKind, string> = {
  asteroid: "#a9b4c4",
  barren: "#a9b4c4",
  desert: "#e8b98a",
  terrestrial: "#7fb6ff",
  ocean: "#6fa8ff",
  ice: "#cfe6ff",
  hothouse: "#f3d27a",
  volcanic: "#f08a5a",
  gasGiant: "#f2d3a6",
  iceGiant: "#9fe6ff",
};

/** Surface terrain colors per body kind: [plain, rough, mountain, ice, liquid, lava]. */
export const TERRAIN_COLORS: Record<BodyKind, readonly [string, string, string, string, string, string]> = {
  asteroid: ["#6f665e", "#5a524b", "#423c37", "#9fb4c4", "#2a4d78", "#c4462a"],
  barren: ["#8f877e", "#756e66", "#56504a", "#b9cfde", "#2a4d78", "#c4462a"],
  desert: ["#c99a5e", "#a97c47", "#7d5a35", "#d7e8f2", "#2f6aa8", "#c4462a"],
  terrestrial: ["#5e9a55", "#4a7d43", "#6e6a5e", "#e3f1fa", "#2c62b0", "#c4462a"],
  ocean: ["#6aa36a", "#55854f", "#77736a", "#e3f1fa", "#24539c", "#c4462a"],
  ice: ["#cfe4f2", "#a9c6da", "#8aa6bc", "#dff0fb", "#3a6c9a", "#c4462a"],
  hothouse: ["#c9a24e", "#a8843c", "#7a5f2c", "#e3d9b0", "#7a6a1c", "#e05a2a"],
  volcanic: ["#5a4a44", "#463833", "#2f2522", "#a8b8c4", "#2a4d78", "#ff6a2a"],
  gasGiant: ["#000", "#000", "#000", "#000", "#000", "#000"],
  iceGiant: ["#000", "#000", "#000", "#000", "#000", "#000"],
};

/** Specimen rarity (FloraEntry.rarity: 1 common, 2 uncommon, 3 rare): gray, green, gold. Mirrors the CSS `--rar*` tokens. */
export const RARITY_COLOR = { 1: "#8a94a6", 2: "#5fd47a", 3: "#f0c14b" } as const;
