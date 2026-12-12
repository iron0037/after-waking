/**
 * Where the story paths point on the star map (AW-325): the Covenant's active errands and Harrow's next lead, by
 * star. The map badges them with a "!" in the path's own color, the way it badges contract work.
 */
import { covenantErrands, covenantLeads } from "./covenant";
import { trailTarget } from "./infamy";
import { newHomeHint } from "./newhome";
import type { GameState } from "./state";
import type { World } from "./world";

export type StoryPath = "covenant" | "harrow" | "remnant";

export interface StoryMark {
  path: StoryPath;
  /** What waits there, in a line. */
  text: string;
}

export function storyMarks(state: GameState, world: World): Map<string, StoryMark[]> {
  const out = new Map<string, StoryMark[]>();
  const add = (systemId: string, mark: StoryMark) => out.set(systemId, [...(out.get(systemId) ?? []), mark]);
  for (const o of covenantErrands(state, world)) if (o.state?.status === "active" && o.systemId) add(o.systemId, { path: "covenant", text: o.title });
  // A Covenant captain's leads for the hard clues (AW-338).
  for (const l of covenantLeads(state, world)) add(l.systemId, { path: "covenant", text: l.text });
  const trail = trailTarget(state, world);
  if (trail) add(trail.systemId, { path: "harrow", text: trail.text });
  const home = newHomeHint(state, world);
  if (home?.systemId) add(home.systemId, { path: "remnant", text: home.text });
  return out;
}
