/**
 * New-game settings (AW-205), chosen once and fixed for the career.
 *
 * - **Universe** settings change what gets generated. They're packed into the high bits of
 *   `GameState.seed` (above 2^32), so everything that regenerates from the seed (the World, the
 *   terrain worker, every cache keyed on the seed) picks them up without being told. The dice only
 *   ever see the low 32 bits (hashSeed drops the rest), so the same base seed lays out the same
 *   Verge whatever the settings; only star count and abundance differ. All-normal packs to 0, so
 *   older saves are unchanged.
 * - **People** settings live in `GameState.settings`.
 *
 * This module imports nothing from the sim at run time, so generation code can use it freely.
 */
import type { GameState } from "./state";

export type Abundance = "scarce" | "normal" | "plentiful";
/** Hostile creatures (AW-215): none at all, the usual, or many more (and more Badlands worlds). */
export type HostileLife = "none" | "normal" | "plentiful";
export type Pace = "slow" | "normal" | "fast";
export type Reliability = "limited" | "normal" | "unwavering";
export type PirateFrequency = "rare" | "normal" | "frequent";
export type PirateStrength = "easy" | "normal" | "hard";
/** Time pressure (AW-314): how hard the clocks run. Off never ends a career on a timer. */
export type TimePressure = "off" | "relaxed" | "standard" | "tight" | "brutal";
export const TIME_PRESSURES: readonly TimePressure[] = ["off", "relaxed", "standard", "tight", "brutal"];
/** The alien species a universe holds (AW-315): rolled at the new game by rank, and packed into the seed. */
export type AlienSpeciesId = "remnant" | "stripfleet";

/** Star-count choices: the galaxy's size and how many of its stars the first scouts charted. */
export const STAR_COUNTS = [22, 16, 30, 40] as const;
export type StarCount = (typeof STAR_COUNTS)[number];
const CHARTED: Record<StarCount, number> = { 16: 9, 22: 12, 30: 15, 40: 18 };

export interface UniverseSettings {
  stars: StarCount;
  ore: Abundance;
  life: Abundance;
  hostile: HostileLife;
  /** Clans with an outpost (AW-23): 0–7, default 3. */
  outposts?: number;
  /** An alien civilization (AW-279): on unless turned off. */
  aliens?: boolean;
  /** Which species (AW-315). Seeds from before it meet the Remnant. Left out, the new game rolls it by rank. */
  species?: AlienSpeciesId;
}

export interface PeopleSettings {
  crewXp: Pace;
  reliability: Reliability;
  /** Officers retire, and the unhappy quit. Off: nobody ever leaves the ship. */
  turnover: boolean;
  clanTrust: Pace;
  pirates: PirateFrequency;
  pirateStrength: PirateStrength;
  /** Time pressure (AW-314); careers from before it count as Standard. */
  timePressure?: TimePressure;
}

export type GameSettings = UniverseSettings & PeopleSettings;

export const DEFAULT_UNIVERSE: UniverseSettings = { stars: 22, ore: "normal", life: "normal", hostile: "normal", outposts: 3, aliens: true };
export const DEFAULT_PEOPLE: PeopleSettings = {
  crewXp: "normal",
  reliability: "normal",
  turnover: true,
  clanTrust: "normal",
  pirates: "normal",
  pirateStrength: "normal",
  timePressure: "standard",
};
/** Saves from before the settings existed: officers then were steadier than the new Normal. */
export const LEGACY_PEOPLE: PeopleSettings = { ...DEFAULT_PEOPLE, reliability: "unwavering" };

// --- the universe, packed into the seed -----------------------------------------------------------

const SEED_SPAN = 2 ** 32;
const ABUNDANCE_CODE: Abundance[] = ["normal", "scarce", "plentiful"];
const HOSTILE_CODE: HostileLife[] = ["normal", "none", "plentiful"];
/** Outpost counts in code order: code 0 is the default 3, so seeds from before outposts get the default. */
const OUTPOST_CODE = [3, 0, 1, 2, 4, 5, 6, 7];
export const OUTPOST_DEFAULT = 3;

/** The seed the player typed (the low 32 bits). */
export function baseSeed(seed: number): number {
  return seed >= SEED_SPAN ? seed % SEED_SPAN : seed;
}

/** Pack universe settings into a seed. All-normal gives back the base seed. */
export function universeSeed(base: number, u: UniverseSettings): number {
  const stars = STAR_COUNTS.indexOf(u.stars);
  const code =
    Math.max(0, stars) + 4 * ABUNDANCE_CODE.indexOf(u.ore) + 12 * ABUNDANCE_CODE.indexOf(u.life) + 36 * Math.max(0, HOSTILE_CODE.indexOf(u.hostile ?? "normal")) +
    108 * Math.max(0, OUTPOST_CODE.indexOf(u.outposts ?? OUTPOST_DEFAULT)) +
    // Aliens: code 0 is on (the default), so seeds from before the setting meet them too.
    864 * (u.aliens === false ? 1 : 0) +
    // The species (AW-315): code 0 is the Remnant, so older seeds keep them.
    1728 * (u.species === "stripfleet" ? 1 : 0);
  return baseSeed(Math.abs(Math.floor(base))) + code * SEED_SPAN;
}

/** The universe settings a seed was made with. */
export function universeOf(seed: number): UniverseSettings {
  const code = Math.floor(seed / SEED_SPAN);
  return {
    stars: STAR_COUNTS[code % 4] ?? 22,
    ore: ABUNDANCE_CODE[Math.floor(code / 4) % 3] ?? "normal",
    life: ABUNDANCE_CODE[Math.floor(code / 12) % 3] ?? "normal",
    hostile: HOSTILE_CODE[Math.floor(code / 36) % 3] ?? "normal",
    outposts: OUTPOST_CODE[Math.floor(code / 108) % 8] ?? OUTPOST_DEFAULT,
    aliens: Math.floor(code / 864) % 2 === 0,
    species: Math.floor(code / 1728) % 2 === 1 ? "stripfleet" : "remnant",
  };
}

/** How many clans have an outpost in this universe. */
export function outpostCountOf(seed: number): number {
  return universeOf(seed).outposts ?? OUTPOST_DEFAULT;
}

export function chartedStars(stars: StarCount): number {
  return CHARTED[stars];
}

const ABUNDANCE_MULT: Record<Abundance, number> = { scarce: 0.6, normal: 1, plentiful: 1.5 };

/** Ore: how many seams a region holds, and (more gently) how big they are. */
export function oreCountMult(seed: number): number {
  return ABUNDANCE_MULT[universeOf(seed).ore];
}
export function oreTonnageMult(seed: number): number {
  return Math.sqrt(ABUNDANCE_MULT[universeOf(seed).ore]);
}
/** Chance a region holds a hidden seam (Hidden Seams perk). */
export function hiddenSeamChance(seed: number): number {
  return { scarce: 0.3, normal: 0.5, plentiful: 0.7 }[universeOf(seed).ore];
}

/** Life: the chance a temperate world (or a wet ice world) carries life, and plant sites per region. */
export function lifeChance(seed: number, kind: "temperate" | "ice"): number {
  const life = universeOf(seed).life;
  return kind === "temperate" ? { scarce: 0.35, normal: 0.6, plentiful: 0.85 }[life] : { scarce: 0.05, normal: 0.1, plentiful: 0.25 }[life];
}
/** Hostile creatures (AW-215): weight on hostile and territorial species, and the share of uncharted living worlds that are Badlands. */
export function hostileLifeOf(seed: number): HostileLife {
  return universeOf(seed).hostile;
}
export function badlandsChance(seed: number): number {
  return { none: 0, normal: 0.15, plentiful: 0.3 }[universeOf(seed).hostile];
}
export function floraSitesRange(seed: number): [number, number] {
  return { scarce: [1, 3], normal: [2, 5], plentiful: [3, 7] }[universeOf(seed).life] as [number, number];
}

// --- people ----------------------------------------------------------------------------------

/** The career's People settings (saves from before them play by the legacy rules). */
export function peopleOf(state: Pick<GameState, "settings">): PeopleSettings {
  const p = state.settings ?? LEGACY_PEOPLE;
  return p.timePressure ? p : { ...p, timePressure: "standard" };
}

/**
 * Years the strip-fleet's hunt takes to reach the Intrepid for a captain folding at a normal pace (AW-314, AW-315),
 * by time pressure; null when the clocks are off.
 */
export const HUNT_YEARS: Record<TimePressure, number | null> = { off: null, relaxed: 12, standard: 8, tight: 5, brutal: 3 };

export function timePressureOf(state: Pick<GameState, "settings">): TimePressure {
  return peopleOf(state).timePressure ?? "standard";
}

/**
 * A playtest switch (AW-315): "?aliens=stripfleet" or "?aliens=remnant" in the page's URL picks the species for a
 * new game instead of the rank's roll (and turns aliens on). Undefined for anything else.
 */
export function forcedSpecies(search: string): AlienSpeciesId | undefined {
  const v = new URLSearchParams(search).get("aliens");
  return v === "stripfleet" || v === "remnant" ? v : undefined;
}

/** The chance a new universe holds the strip-fleet rather than the Remnant, by rank (docs/game_design.md). */
export function stripFleetOdds(d: Difficulty | "custom"): number {
  return d === "ensign" ? 0 : d === "admiral" ? 0.75 : 0.5;
}

const PACE_MULT: Record<Pace, number> = { slow: 0.6, normal: 1, fast: 1.6 };

export function crewXpMult(p: PeopleSettings): number {
  return PACE_MULT[p.crewXp];
}

/** Goodwill gains with the clans (losses are unchanged). */
export function clanTrustMult(p: PeopleSettings): number {
  return { slow: 0.6, normal: 1, fast: 1.5 }[p.clanTrust];
}

export function pirateChanceMult(p: PeopleSettings): number {
  return { rare: 0.4, normal: 1, frequent: 1.7 }[p.pirates];
}

/** Raider hulls, guns and shields. */
export function pirateStrengthMult(p: PeopleSettings): number {
  return { easy: 0.75, normal: 1, hard: 1.3 }[p.pirateStrength];
}

export interface ReliabilityRules {
  /** Where happiness settles with nothing happening. */
  baseline: number;
  /** Days away before a long haul wears on the crew, and how hard it wears (per day). */
  longHaulDays: number;
  longHaulPerDay: number;
  /** Loyalty lost to unhappiness runs this much faster. */
  loyaltyLossMult: number;
  /** Added to the score below which someone gives notice (and must beat to stay). */
  noticeShift: number;
}

/** Unwavering is how the crew behaved before the settings existed. */
export const RELIABILITY: Record<Reliability, ReliabilityRules> = {
  unwavering: { baseline: 55, longHaulDays: 90, longHaulPerDay: 0.2, loyaltyLossMult: 1, noticeShift: 0 },
  normal: { baseline: 52, longHaulDays: 75, longHaulPerDay: 0.3, loyaltyLossMult: 1.5, noticeShift: 4 },
  limited: { baseline: 45, longHaulDays: 45, longHaulPerDay: 0.5, loyaltyLossMult: 2, noticeShift: 10 },
};

/** "Commander · 22 stars · ore normal · …": the preset (or Custom) and the settings in one line, for reports. */
export function settingsLine(s: GameSettings): string {
  return [
    DIFFICULTY_LABELS[difficultyOf(s)],
    `${s.stars} stars`,
    `ore ${s.ore}`,
    `life ${s.life}`,
    `hostile life ${s.hostile ?? "normal"}`,
    `${s.outposts ?? OUTPOST_DEFAULT} outposts`,
    `leveling ${s.crewXp}`,
    `reliability ${s.reliability}`,
    s.turnover ? "turnover on" : "turnover off",
    `clan trust ${s.clanTrust}`,
    `pirates ${s.pirates}, ${s.pirateStrength}`,
    `time pressure ${s.timePressure ?? "standard"}`,
  ].join(" · ");
}

// --- difficulty presets (AW-313, docs/game_design.md "Difficulty presets") ---------------------------

/** Five presets, named for naval ranks, from easy to as brutal as possible. */
export const DIFFICULTIES = ["ensign", "lieutenant", "commander", "captain", "admiral"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const DEFAULT_DIFFICULTY: Difficulty = "commander";

/** The rules a preset sets. Stars, outposts and aliens stay the player's own choice in every preset. */
export type PresetRules = Pick<UniverseSettings, "ore" | "life" | "hostile"> & PeopleSettings;

export const PRESETS: Record<Difficulty, PresetRules> = {
  ensign: { ore: "plentiful", life: "plentiful", hostile: "none", crewXp: "fast", clanTrust: "fast", reliability: "unwavering", turnover: true, pirates: "rare", pirateStrength: "easy", timePressure: "off" },
  lieutenant: { ore: "normal", life: "normal", hostile: "normal", crewXp: "fast", clanTrust: "fast", reliability: "normal", turnover: true, pirates: "rare", pirateStrength: "normal", timePressure: "relaxed" },
  commander: { ore: "normal", life: "normal", hostile: "normal", crewXp: "normal", clanTrust: "normal", reliability: "normal", turnover: true, pirates: "normal", pirateStrength: "normal", timePressure: "standard" },
  captain: { ore: "normal", life: "normal", hostile: "normal", crewXp: "normal", clanTrust: "normal", reliability: "limited", turnover: true, pirates: "frequent", pirateStrength: "normal", timePressure: "tight" },
  admiral: { ore: "scarce", life: "scarce", hostile: "plentiful", crewXp: "slow", clanTrust: "slow", reliability: "limited", turnover: true, pirates: "frequent", pirateStrength: "hard", timePressure: "brutal" },
};

export const DIFFICULTY_LABELS: Record<Difficulty | "custom", string> = {
  ensign: "Ensign",
  lieutenant: "Lieutenant",
  commander: "Commander",
  captain: "Captain",
  admiral: "Admiral",
  custom: "Custom",
};

const PRESET_KEYS = Object.keys(PRESETS.commander) as (keyof PresetRules)[];

/** Apply a preset: its rules over the given settings, leaving stars, outposts and aliens alone. */
export function applyPreset(d: Difficulty, universe: UniverseSettings): { universe: UniverseSettings; people: PeopleSettings } {
  const r = PRESETS[d];
  return {
    universe: { ...universe, ore: r.ore, life: r.life, hostile: r.hostile },
    people: { crewXp: r.crewXp, clanTrust: r.clanTrust, reliability: r.reliability, turnover: r.turnover, pirates: r.pirates, pirateStrength: r.pirateStrength, timePressure: r.timePressure },
  };
}

/** Which preset these settings are, or "custom" once any one rule differs from every preset. */
export function difficultyOf(s: Partial<PresetRules>): Difficulty | "custom" {
  const value = (k: keyof PresetRules) => s[k] ?? (k === "hostile" ? "normal" : k === "timePressure" ? "standard" : undefined);
  return DIFFICULTIES.find((d) => PRESET_KEYS.every((k) => value(k) === PRESETS[d][k])) ?? "custom";
}

/** A career's difficulty, from its seed and People settings (older saves work it out the same way). */
export function difficultyOfState(state: Pick<GameState, "seed" | "settings">): Difficulty | "custom" {
  return difficultyOf({ ...universeOf(state.seed), ...peopleOf(state) });
}

// --- labels, for the new-game page and the roster ---------------------------------------------------

export interface SettingChoice<T> {
  value: T;
  label: string;
}

export const SETTING_LABELS = {
  abundance: [
    { value: "scarce", label: "Scarce" },
    { value: "normal", label: "Normal" },
    { value: "plentiful", label: "Plentiful" },
  ] as SettingChoice<Abundance>[],
  hostile: [
    { value: "none", label: "None" },
    { value: "normal", label: "Normal" },
    { value: "plentiful", label: "Plentiful" },
  ] as SettingChoice<HostileLife>[],
  pace: [
    { value: "slow", label: "Slow" },
    { value: "normal", label: "Normal" },
    { value: "fast", label: "Fast" },
  ] as SettingChoice<Pace>[],
  reliability: [
    { value: "limited", label: "Limited" },
    { value: "normal", label: "Normal" },
    { value: "unwavering", label: "Unwavering" },
  ] as SettingChoice<Reliability>[],
  pirates: [
    { value: "rare", label: "Rare" },
    { value: "normal", label: "Normal" },
    { value: "frequent", label: "Frequent" },
  ] as SettingChoice<PirateFrequency>[],
  timePressure: [
    { value: "off", label: "Off" },
    { value: "relaxed", label: "Relaxed" },
    { value: "standard", label: "Standard" },
    { value: "tight", label: "Tight" },
    { value: "brutal", label: "Brutal" },
  ] as SettingChoice<TimePressure>[],
  pirateStrength: [
    { value: "easy", label: "Easy" },
    { value: "normal", label: "Normal" },
    { value: "hard", label: "Hard" },
  ] as SettingChoice<PirateStrength>[],
};
