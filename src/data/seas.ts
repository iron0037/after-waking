/**
 * Exotic seas (AW-189, world generation 3): oceans that aren't water. Each kind follows from a
 * world's temperature, pressure and air (src/sim/bodies.ts, exoticSea); this file says what they're
 * called, how they look, whether the amphibious rover needs its sealed hull to cross them, and what can be dredged from them.
 */
import type { CommodityId } from "./commodities";

export type SeaKind = "ammonia" | "methane" | "acid" | "nitrogen";

export interface SeaInfo {
  /** "liquid methane" */
  liquid: string;
  /** For the surface map's liquid tint. */
  color: string;
  /** Why the amphibious rover needs the sealed hull to cross this sea (AW-376), or null if it doesn't. */
  sealNeeded: string | null;
  /** What the rover dredges from the seabed here, with relative weights. */
  dredge: [CommodityId, number][];
  /** One line for the world's description. */
  note: string;
}

export const SEAS: Record<SeaKind, SeaInfo> = {
  ammonia: {
    liquid: "liquid ammonia",
    color: "#9fae7a",
    sealNeeded: null,
    dredge: [
      ["ammonia", 3],
      ["waterIce", 1],
    ],
    note: "Seas of liquid ammonia, cold and pungent. The amphibious rover crosses them as it is.",
  },
  methane: {
    liquid: "liquid methane",
    color: "#3b3326",
    sealNeeded: "Liquid methane is too thin to float the rover and cold enough to freeze its jets. It needs the sealed hull.",
    dredge: [
      ["methane", 3],
      ["waterIce", 1],
    ],
    note: "Dark, still seas of liquid methane and ethane under an orange sky. The amphibious rover needs a sealed hull.",
  },
  nitrogen: {
    liquid: "liquid nitrogen",
    color: "#a8c6d4",
    sealNeeded: "Liquid nitrogen at −200 °C would crack the rover's floats and freeze its jets solid. It needs the sealed hull.",
    dredge: [
      ["waterIce", 2],
      ["deuterium", 0.6],
    ],
    note: "Clear, still seas of liquid nitrogen, close to freezing. The ice under them is rich in deuterium. The amphibious rover needs a sealed hull.",
  },
  acid: {
    liquid: "sulfuric acid",
    color: "#c9c25a",
    sealNeeded: "Sulfuric acid would eat through the rover's hull skirt in an hour. It needs the sealed hull.",
    dredge: [
      ["copper", 2],
      ["rareEarths", 1.5],
      ["platinum", 0.4],
    ],
    note: "Hot seas of sulfuric acid, thick with dissolved metals. The amphibious rover needs a sealed hull.",
  },
};
