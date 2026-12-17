/**
 * The surface vehicle (AW-17, AW-376): one rover. With the amphibious conversion it also crosses open water, dredges
 * the seabed and meets sea life; exotic seas need the sealed hull too. (The survey boat it replaced was a second
 * vehicle; old saves are converted in save.ts.) Pure helpers only; the verbs live in actions.ts.
 */
import { SEAS } from "../data/seas";
import type { World } from "./world";
import type { Mobility } from "./pathfinding";
import { effectiveStats } from "./perks";
import type { GameState } from "./state";
import { Terrain } from "./surface";
import type { Vec2 } from "./units";

/** Sea creatures keep to open water. */
export function waterOnlyMobility(): Mobility {
  return { canClimb: false, water: true };
}

/** Is this hex open water? */
export function siteOnWater(world: World, bodyId: string, p: Vec2): boolean {
  return world.surface(bodyId).terrainAt(p.x, p.y) === Terrain.liquid;
}

/** Has the rover had its amphibious conversion? */
export function isAmphibious(state: GameState): boolean {
  return effectiveStats(state).amphibious;
}

/** Why the rover can't take to this world's seas, or null if it can. */
export function seaBlocker(state: GameState, world: World, bodyId: string): string | null {
  const stats = effectiveStats(state);
  if (!stats.amphibious) return "The rover can't cross water without its amphibious conversion. The Midshipmen fit them.";
  const sea = world.body(bodyId).body.sea;
  const needs = sea ? SEAS[sea].sealNeeded : null;
  if (needs && !stats.sealedHull) return `${needs} Check the Shipyard.`;
  return null;
}

/** Can the rover cross this world's seas? */
export function canSwim(state: GameState, world: World, bodyId: string): boolean {
  return seaBlocker(state, world, bodyId) === null;
}

/** Why the rover can't work a site at sea here (seabed deposits, sea life), or null if it can (or the site is ashore). */
export function wetSiteBlocker(state: GameState, world: World, bodyId: string, p: Vec2, what: "deposit" | "plants"): string | null {
  if (!siteOnWater(world, bodyId, p)) return null;
  const why = seaBlocker(state, world, bodyId);
  if (!why) return null;
  return effectiveStats(state).amphibious ? why : what === "deposit" ? "That seam is under the sea: the rover needs its amphibious conversion to dredge it." : "That's sea life: the rover needs its amphibious conversion to reach it.";
}
