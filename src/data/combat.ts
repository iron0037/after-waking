/**
 * Combat v1 (M3): pirates. Raider templates and the numbers behind the battle. Rules live in
 * src/sim/combat.ts. See docs/game_design.md (Combat v1).
 */

/** Ship systems that take damage. Hull is hit points; the rest are percentages of impairment. */
export type ShipSystem = "drives" | "weapons" | "sensors";
export type FireTarget = "hull" | ShipSystem;

/** 0 = close, 1 = medium, 2 = long. */
export type RangeBand = 0 | 1 | 2;
export const RANGE_NAMES = ["close", "medium", "long"] as const;

/** Chance a kinetic battery hits at each range (lasers are steadier). */
export const KINETIC_HIT = [0.8, 0.5, 0.2] as const;
export const LASER_HIT = [0.75, 0.7, 0.6] as const;

export interface RaiderTemplate {
  id: string;
  name: string;
  hull: number;
  laser: number;
  kinetic: number;
  shields: number;
  /** Relative speed; the stock freighter is 1. */
  speed: number;
  /** What Helm pays for bringing one to heel. */
  bounty: number;
  /** Below this share of hull, they think about running or striking. */
  nerve: number;
  /** What Helm pays for the raider captain, handed over alive. */
  captainBounty: number;
  /** Crew aboard besides the captain, and tonnes of plunder in their hold. */
  crew: [number, number];
  lootT: [number, number];
}

export const RAIDERS: readonly RaiderTemplate[] = [
  { id: "skiff", name: "raider skiff", hull: 60, laser: 7, kinetic: 0, shields: 0, speed: 1.15, bounty: 2_500, nerve: 0.45, captainBounty: 2_000, crew: [2, 3], lootT: [4, 10] },
  { id: "gunboat", name: "pirate gunboat", hull: 100, laser: 8, kinetic: 14, shields: 4, speed: 1.0, bounty: 5_000, nerve: 0.35, captainBounty: 4_000, crew: [3, 5], lootT: [10, 25] },
  { id: "corsair", name: "corsair", hull: 175, laser: 13, kinetic: 18, shields: 10, speed: 1.05, bounty: 9_000, nerve: 0.3, captainBounty: 7_000, crew: [4, 6], lootT: [20, 40] },
  // The heavy raider (playtest 12): rare, and drawn to captains who've made a name beating the others.
  { id: "marauder", name: "marauder", hull: 230, laser: 15, kinetic: 26, shields: 13, speed: 0.95, bounty: 14_000, nerve: 0.25, captainBounty: 10_000, crew: [5, 8], lootT: [30, 55] },
];

export const RAIDER_CAPTAINS = [
  "Mags Orlov", "Teo Vance", "the Widow Sarr", "Dace Mbeki", "Ruth Calloway", "Ivo Brandt", "Kesh Amari", "Old Pell",
] as const;

/** What Helm pays a head for raider crew handed over (besides the captain). */
export const HEAD_BOUNTY = 400;

/** The stock freighter's fighting numbers, before upgrades. */
export const BASE_COMBAT = { hull: 100, laser: 6, kinetic: 0, shields: 0 } as const;

// --- the pirate's side (AW-297) -------------------------------------------------------------------

/** A merchant ship a captain can hunt: laden and slow, it runs rather than fights, and strikes once it's hurt or can't run. */
export interface MerchantTemplate {
  id: string;
  name: string;
  hull: number;
  laser: number;
  kinetic: number;
  shields: number;
  speed: number;
  /** Below this share of hull, they strike their colors. */
  nerve: number;
  crew: [number, number];
  /** What the hold is worth at the Intrepid's prices, in credits. */
  cargoValue: [number, number];
  /** Whose ship it is: their clan takes it badly when the attack is reported. */
  clans: readonly ("diggers" | "midshipmen" | "lyceum" | "exchange")[];
  /** How often it turns up in the lanes, relative to the others. */
  weight: number;
}

export const MERCHANTS: readonly MerchantTemplate[] = [
  { id: "ore-hauler", name: "ore hauler", hull: 90, laser: 4, kinetic: 0, shields: 2, speed: 0.7, nerve: 0.6, crew: [3, 5], cargoValue: [4_000, 8_000], clans: ["diggers", "midshipmen"], weight: 5 },
  { id: "free-trader", name: "free trader", hull: 110, laser: 8, kinetic: 6, shields: 6, speed: 0.8, nerve: 0.5, crew: [4, 6], cargoValue: [7_000, 14_000], clans: ["diggers", "lyceum", "midshipmen"], weight: 4 },
  { id: "exchange-freighter", name: "Exchange freighter", hull: 140, laser: 10, kinetic: 10, shields: 7, speed: 0.75, nerve: 0.45, crew: [5, 8], cargoValue: [14_000, 25_000], clans: ["exchange"], weight: 2 },
];

/** The Exchange's debt collectors: fast, well armed, and in no hurry to quit. They pay no bounty. */
export const ENFORCER: RaiderTemplate = {
  id: "enforcer", name: "Exchange enforcer", hull: 170, laser: 14, kinetic: 16, shields: 12, speed: 1.1, bounty: 0, nerve: 0.25, captainBounty: 0, crew: [5, 7], lootT: [0, 0],
};

/** A Helm patrol station's cutter (AW-297): fast, well shielded, and it won't strike for long. No bounty: it's the law. */
export const PATROL_CUTTER: RaiderTemplate = {
  id: "patrol-cutter", name: "Helm patrol cutter", hull: 200, laser: 16, kinetic: 14, shields: 14, speed: 1.2, bounty: 0, nerve: 0.3, captainBounty: 0, crew: [6, 9], lootT: [0, 0],
};
export const PATROL_CAPTAINS = ["Achebe", "Varga", "Moss", "Quist", "Ferrante"] as const;

/** The Exchange's salvage cutter working Harrow's ghost ship (AW-297): a recovery crew with real guns, and no bounty. */
export const SALVAGE_CUTTER: RaiderTemplate = {
  id: "salvage-cutter", name: "Exchange salvage cutter", hull: 190, laser: 14, kinetic: 16, shields: 11, speed: 1.0, bounty: 0, nerve: 0.4, captainBounty: 0, crew: [5, 8], lootT: [0, 0],
};
export const SALVAGE_CAPTAINS = ["Okafor", "Lindqvist", "Ruiz", "Kowalczyk", "Tan"] as const;

export const ENFORCER_CAPTAINS = ["Haas", "Imre", "Dunmore", "Ashby", "Wren"] as const;
export const MERCHANT_CAPTAINS = ["Lund", "Okafor", "Reyna", "Szabo", "Hale", "Mori"] as const;

/**
 * The strip-fleet's ships (AW-315): a fast scout cutter that ranges ahead of the fleet, and the reaver that guards it.
 * They pay no bounty and take no prisoners: beaten, they scuttle.
 */
export const STRIP_SCOUT: RaiderTemplate = {
  id: "strip-scout", name: "strip-fleet cutter", hull: 140, laser: 14, kinetic: 10, shields: 10, speed: 1.2, bounty: 0, nerve: 0.35, captainBounty: 0, crew: [0, 0], lootT: [0, 0],
};
export const STRIP_REAVER: RaiderTemplate = {
  id: "strip-reaver", name: "strip-fleet reaver", hull: 260, laser: 18, kinetic: 24, shields: 15, speed: 1.0, bounty: 0, nerve: 0.2, captainBounty: 0, crew: [0, 0], lootT: [0, 0],
};
