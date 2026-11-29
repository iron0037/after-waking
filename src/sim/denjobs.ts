/**
 * A pirate's den's job board (AW-297, phase 2): raids, a named prize, and smuggling runs. The Freebooters post them
 * and pay for them; they're contracts like any other (contracts.ts), signed and handed in at the den.
 *
 * - raid: take N merchant ships anywhere after signing (state.stats.merchantsTaken counts them).
 * - prize: a rich, escorted Exchange convoy passes a named system within a window of days. Hunting there in the
 *   window turns it up most days; taking it completes the job (and its hold is yours too).
 * - smuggle: crates for a named outpost or the Intrepid. On arrival Helm may inspect the ship: through, and the job
 *   is ready to hand in there; caught, the crates are seized, there's a fine, and the job fails.
 */
import { MERCHANT_CAPTAINS, type MerchantTemplate } from "../data/combat";
import type { Contract } from "./contracts";
import { stationLevel } from "./crew";
import { distanceLy } from "./galaxy";
import { helmWatches, laneTraffic } from "./piracy";
import { knownOutposts, outposts, type Outpost } from "./outposts";
import { changeRep } from "./reputation";
import type { Rng } from "./rng";
import { log, withRng, type GameState } from "./state";
import { DAY } from "./units";
import type { World } from "./world";

/** What a den pays for each merchant taken on a raid contract (the holds are yours besides). */
export const RAID_PAY_PER_SHIP = 3_000;
/** The scheduled convoy: an Exchange freighter with an escort riding close; their guns are counted as one ship. */
export const CONVOY: MerchantTemplate = {
  id: "exchange-convoy",
  name: "Exchange convoy",
  hull: 260,
  laser: 16,
  kinetic: 18,
  shields: 12,
  speed: 0.8,
  nerve: 0.35,
  crew: [8, 12],
  cargoValue: [30_000, 45_000],
  clans: ["exchange"],
  weight: 0,
};
/** In the convoy's window, each day's watch in its system has this chance to find it. */
export const CONVOY_DAILY = 0.5;
/** Smuggled crates take this much hold apiece. */
export const CRATE_T = 2;

// --- posting the jobs ------------------------------------------------------------------------------

function where(world: World, o: Outpost): string {
  const { body, detail } = world.body(o.bodyId);
  return `${o.name} on ${body.name} in ${detail.system.name}`;
}

export function raidJob(o: Outpost, rng: Rng, serial: number): Contract {
  const count = rng.int(2, 3);
  return {
    id: `outpost-${serial}`,
    clan: "freebooters",
    kind: "raid",
    title: `${o.name}: take ${count} merchant ships`,
    text: `The den's backers want the lanes squeezed. Take ${count} merchant ships, anywhere, and report back here. The holds are yours to keep or fence.`,
    count,
    reward: Math.round((RAID_PAY_PER_SHIP * count + rng.range(0, 1_500)) / 50) * 50,
    durationDays: rng.int(90, 150),
    deadline: null,
    status: "offered",
    postedAt: o.id,
    turnInAt: o.id,
  };
}

/** A convoy run through a system with traffic within 15 ly of the den that Helm doesn't patrol, or null if there's none. */
export function prizeJob(state: GameState, world: World, o: Outpost, rng: Rng, serial: number): Contract | null {
  const options = world.galaxy.systems.filter(
    (s) => !s.home && laneTraffic(world, s.id) > 0 && !helmWatches(world, s.id) && distanceLy(world.galaxy, o.systemId, s.id) <= 15,
  );
  if (options.length === 0) return null;
  const sys = rng.pick(options);
  const lead = rng.int(10, 25);
  const span = rng.int(12, 20);
  const captain = rng.pick(MERCHANT_CAPTAINS);
  return {
    id: `outpost-${serial}`,
    clan: "freebooters",
    kind: "prize",
    title: `${o.name}: the convoy through ${sys.name}`,
    text:
      `Word from a loose-lipped clerk: an Exchange convoy under Captain ${captain}, holds full and an escort riding close, passes through ` +
      `${sys.name} from day ${lead} to day ${lead + span} after you sign. Lie in wait there and take her. The den pays for the job; the hold is yours.`,
    prizeSystemId: sys.id,
    windowFromDays: lead,
    windowDays: span,
    reward: Math.round((9_000 + rng.range(0, 3_000)) / 50) * 50,
    durationDays: lead + span + 40,
    deadline: null,
    status: "offered",
    postedAt: o.id,
    turnInAt: o.id,
  };
}

/** Crates for an outpost of another clan, or the Intrepid (never for an outlaw, who can't dock there). */
export function smuggleJob(state: GameState, world: World, o: Outpost, rng: Rng, serial: number, outlaw: boolean): Contract | null {
  const outpostsThere = knownOutposts(state, world).filter((x) => x.clan !== "freebooters" && distanceLy(world.galaxy, o.systemId, x.systemId) <= 15);
  const toIntrepid = !outlaw && rng.chance(0.4);
  if (!toIntrepid && outpostsThere.length === 0) return null;
  const dest = toIntrepid ? null : rng.pick(outpostsThere);
  const crates = rng.int(4, 10);
  const goods = rng.pick(["unlicensed med-stims", "Archive cores nobody's supposed to have", "untaxed plicite", "stolen drive parts", "Covenant pamphlets"]);
  const name = dest ? where(world, dest) : "the Intrepid";
  return {
    id: `outpost-${serial}`,
    clan: "freebooters",
    kind: "smuggle",
    title: `${o.name}: ${crates} crates for ${dest ? dest.name : "the Intrepid"}`,
    text: `${crates} crates of ${goods} (${CRATE_T} t each), for a buyer at ${name}. Helm may search you when you arrive: get through, and you're paid there.`,
    crates,
    reward: Math.round((1_100 * crates + (dest ? 0 : 3_000) + rng.range(0, 1_500)) / 50) * 50,
    durationDays: rng.int(80, 140),
    deadline: null,
    status: "offered",
    postedAt: o.id,
    ...(dest ? { turnInAt: dest.id } : {}),
  };
}

// --- the prize -----------------------------------------------------------------------------------

/** The active prize job whose convoy is in this system right now, if any. */
export function convoyHere(state: GameState, systemId: string): Contract | undefined {
  return (state.contracts ?? []).find(
    (c) =>
      c.kind === "prize" &&
      c.status === "active" &&
      !c.prizeTaken &&
      c.prizeSystemId === systemId &&
      state.time >= (c.acceptedAt ?? 0) + (c.windowFromDays ?? 0) * DAY &&
      state.time <= (c.acceptedAt ?? 0) + ((c.windowFromDays ?? 0) + (c.windowDays ?? 0)) * DAY,
  );
}

/** The convoy was taken: its job is ready to hand in. */
export function convoyTaken(state: GameState, contractId: string): void {
  const c = (state.contracts ?? []).find((x) => x.id === contractId);
  if (c) c.prizeTaken = true;
}

// --- smuggling -----------------------------------------------------------------------------------

/** Chance Helm searches the ship arriving with crates: the Intrepid and Helm's own stations look hardest. `place` is an outpost id, or "intrepid". */
export function inspectionChance(state: GameState, world: World, place: string): number {
  const o = place === "intrepid" ? null : outposts(world).find((x) => x.id === place);
  let p = place === "intrepid" ? 0.35 : o?.clan === "helm" ? 0.5 : 0.2;
  // Pirate colors draw a closer look; a good comms officer talks the inspectors past the hold; a Freebooter captain knows the tricks.
  if ((state.ship.hull ?? "freighter") === "corsair") p *= 1.4;
  p *= 1 - 0.05 * stationLevel(state, "comms");
  if (state.captain.clan === "freebooters") p *= 0.75;
  return Math.max(0.05, Math.min(0.8, p));
}

/** The fine for smuggling: Helm takes this per crate. */
export const SMUGGLING_FINE_PER_CRATE = 800;

/**
 * Arriving somewhere with crates for it (the Intrepid, or an outpost): Helm may search the ship. Called when the
 * ship docks or sets down beside an outpost. Returns journal-worthy text, or null if nothing was carried here.
 */
export function smugglersArrive(state: GameState, world: World, place: string): string | null {
  const jobs = (state.contracts ?? []).filter((c) => c.kind === "smuggle" && c.status === "active" && (c.turnInAt ?? "intrepid") === place && !c.smuggledIn);
  if (jobs.length === 0) return null;
  const crates = jobs.reduce((n, c) => n + (c.crates ?? 0), 0);
  const caught = withRng(state, (rng) => rng.next() < inspectionChance(state, world, place));
  if (!caught) {
    for (const c of jobs) c.smuggledIn = true;
    const text = `The inspectors waved you through. ${crates} crate${crates === 1 ? "" : "s"} for the buyer here: hand the job in to get paid.`;
    log(state, "info", text);
    return text;
  }
  const fine = SMUGGLING_FINE_PER_CRATE * crates;
  const paid = Math.min(state.credits, fine);
  state.credits -= paid;
  for (const c of jobs) c.status = "failed";
  changeRep(state, "helm", -8, "Caught smuggling");
  const text =
    `Helm searched the hold and found the crates: ${crates} seized, and a ${fine.toLocaleString()} cr fine` +
    (paid < fine ? ` (you could pay ${paid.toLocaleString()}; the rest is forgiven, not forgotten)` : "") +
    `. The Freebooters won't pay for crates that never arrived.`;
  log(state, "warning", text);
  changeRep(state, "freebooters", -2, "Lost a smuggled cargo");
  return text;
}

/** Hold taken by crates aboard for active smuggling jobs. */
export function cratesAboardT(state: GameState): number {
  return (state.contracts ?? []).filter((c) => c.kind === "smuggle" && c.status === "active" && !c.smuggledIn).reduce((t, c) => t + (c.crates ?? 0) * CRATE_T, 0);
}

export const DEN_JOB_NAMES = { raid: "Raid", prize: "Prize", smuggle: "Smuggling" } as const;
