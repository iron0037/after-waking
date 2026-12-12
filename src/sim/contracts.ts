/**
 * The job board. Clans post contracts at the Intrepid: deliveries, specimen collection, survey
 * work. New captains start with a few easy ones that teach the loop and pay a cushion.
 *
 * This module deliberately avoids importing runtime code from state.ts (it's called from
 * advanceTime), so it writes journal entries and runs its RNG directly.
 */
import { changeRep, clanRefuses, contractRepGain, REP_LAPSE, repPayMult, TIER_INFO } from "./reputation";
import { fuelPriceFor, NEW_SPECIES_BONUS } from "./actions";
import { specimenJob, specimenJobPossible } from "./specimenjobs";
import { contractSignedHere, contractTurnInHere, PASSENGER_T, passengerJob } from "./outpostjobs";
import { CRATE_T, cratesAboardT } from "./denjobs";
import { currentOutpost } from "./outpostservices";
import { COMMODITIES, GAS_IDS, type CommodityId, type GasId } from "../data/commodities";
import { CLAN_NAMES, type ClanId } from "../data/ship";
import { awardXp, crewBonuses } from "./crew";
import { oreEquivalent, takeOreEquivalent } from "./refinery";
import { bondClan, cheerAll } from "./sentiment";
import { effectiveStats, hasPerk } from "./perks";
import { fail, ok, type Result } from "./result";
import { Rng } from "./rng";
import { cargoTonnes, removeCargo } from "./ship";
import type { GameState } from "./state";
import { DAY } from "./units";
import { fuelPrice } from "./economy";
import { distanceLy } from "./galaxy";
import { World } from "./world";

export type ContractKind = "deliver" | "specimens" | "survey" | "probe" | "passengers" | "hunt" | "raid" | "prize" | "smuggle" | "breakout";
/** "withdrawn": taken off the board before anyone took it on (AW-319). */
export type ContractStatus = "offered" | "active" | "done" | "failed" | "withdrawn";

export interface Contract {
  id: string;
  clan: ClanId;
  kind: ContractKind;
  title: string;
  text: string;
  reward: number;
  /** Days allowed once accepted. */
  durationDays: number;
  /** Absolute deadline, set when accepted. */
  deadline: number | null;
  status: ContractStatus;
  starter?: boolean;
  // deliver
  commodity?: CommodityId;
  tonnes?: number;
  // specimens: from one world (bodyId, the Meadow starter), or of one species from anywhere (AW-242)
  bodyId?: string;
  count?: number;
  species?: string;
  /** Worlds the species is known on, nearest first (a hint, not a rule). */
  bodyIds?: string[];
  // survey
  surveyBodyIds?: string[];
  /** A Preferred Captain's private offer. */
  exclusive?: boolean;
  /** Helm's survey asked in return for its fund's help; skipping it costs Helm's goodwill. */
  obligation?: boolean;
  // probe (atmospheric survey): dive to at least this band on bodyId and bring the probe back
  depth?: number;
  /** When it was signed (dives before this don't count). */
  acceptedAt?: number;
  // outposts (AW-23): where it's signed and where it's handed in (an outpost id; none means the Intrepid)
  postedAt?: string;
  turnInAt?: string;
  /** passengers: how many ride out (each takes PASSENGER_T of hold) */
  passengers?: number;
  /** hunt: raiders beaten before it was signed (count holds how many more it needs) */
  beatenAtStart?: number;
  // A den's work (AW-297, denjobs.ts)
  /** raid: merchants taken before it was signed (count holds how many more it needs) */
  takenAtStart?: number;
  /** prize: the convoy's system, and its window (days after signing, and how long it lasts) */
  prizeSystemId?: string;
  windowFromDays?: number;
  windowDays?: number;
  /** prize: the convoy was taken */
  prizeTaken?: boolean;
  /** breakout: the Helm patrol station holding the den's people, and whether they're free */
  stationId?: string;
  brokenOut?: boolean;
  /** smuggle: crates aboard (CRATE_T each), and whether they got past the inspectors where they were going */
  crates?: number;
  smuggledIn?: boolean;
  /** What was actually paid on completion (reward plus the comms officer's bonus). */
  paid?: number;
}

/** Specimens are keyed "bodyId|species". */
export function specimenKey(bodyId: string, species: string): string {
  return `${bodyId}|${species}`;
}

export function specimensFrom(specimens: Record<string, number> | undefined, bodyId: string): number {
  let n = 0;
  for (const [key, count] of Object.entries(specimens ?? {})) if (key.startsWith(`${bodyId}|`)) n += count;
  return n;
}

/** Does this rack ("bodyId|species") count toward a specimen contract? */
export function specimenFits(c: Contract, key: string): boolean {
  if (c.species) return key.split("|")[1] === c.species;
  return key.startsWith(`${c.bodyId}|`);
}

/** Specimens in these racks that count toward a specimen contract. */
export function contractSpecimens(specimens: Record<string, number> | undefined, c: Contract): number {
  let n = 0;
  for (const [key, count] of Object.entries(specimens ?? {})) if (specimenFits(c, key)) n += count;
  return n;
}

/** Easy first jobs, built around the home systems. */
export function starterContracts(world: World, preSurveyed: readonly string[]): Contract[] {
  const contracts: Contract[] = [
    {
      id: "starter-iron",
      clan: "exchange",
      kind: "deliver",
      title: "First haul",
      text:
        "The Exchange is short of structural metal for the hull-patching crews and pays a premium to new captains who prove they can deliver. Bring back 60 t of iron-nickel ore.",
      commodity: "ironNickel",
      tonnes: 60,
      reward: 4_500,
      durationDays: 300,
      deadline: null,
      status: "offered",
      starter: true,
    },
  ];

  const meadow = world.galaxy.systems
    .filter((s) => s.home)
    .flatMap((s) => world.system(s.id).bodies)
    .find((b) => b.nickname === "the Meadow");
  if (meadow) {
    contracts.push({
      id: "starter-meadow",
      clan: "lyceum",
      kind: "specimens",
      title: "Samples from the Meadow",
      text: `The Lyceum's botanists want fresh specimens from ${meadow.name}, the little living world the first scouts called the Meadow. Collect 4 flora samples there. The air is thin but harmless; it's a gentle first landing.`,
      bodyId: meadow.id,
      count: 4,
      reward: 5_000,
      durationDays: 360,
      deadline: null,
      status: "offered",
      starter: true,
    });
  }

  for (const sys of world.galaxy.systems.filter((s) => s.home)) {
    const targets = world
      .system(sys.id)
      .bodies.filter((b) => b.regions > 0 && !preSurveyed.includes(b.id))
      .slice(0, 2);
    if (targets.length < 2) continue;
    contracts.push({
      id: "starter-survey",
      clan: "helm",
      kind: "survey",
      title: "Finish the scouts' charts",
      text: `Helm wants the ${sys.name} charts completed. Fly detailed orbital surveys of ${targets.map((b) => b.name).join(" and ")}.`,
      surveyBodyIds: targets.map((b) => b.id),
      reward: 3_500,
      durationDays: 300,
      deadline: null,
      status: "offered",
      starter: true,
    });
    break;
  }
  return contracts;
}

/** Commodities the Intrepid regularly posts delivery contracts for, and who posts them. */
const DEMAND: readonly (readonly [CommodityId, ClanId, number])[] = [
  ["ironNickel", "exchange", 30],
  ["copper", "midshipmen", 25],
  ["titanium", "midshipmen", 20],
  ["waterIce", "helm", 15],
  ["rareEarths", "lyceum", 12],
  ["uranium", "diggers", 8],
];

const DELIVERY_FLAVOR: Record<ClanId, string> = {
  exchange: "The Exchange has buyers lined up and will pay over market for a guaranteed lot.",
  midshipmen: "The Midshipmen's yards are behind on a refit and need stock fast.",
  helm: "Helm is topping up the Intrepid's reserves and pays well for reliability.",
  lyceum: "The Lyceum needs feedstock for its instrument shops.",
  diggers: "The Diggers' refiners are idle and they'd rather pay you than wait.",
  covenant: "The Covenant needs supplies and asks few questions.",
  freebooters: "Someone wants this delivered quietly. The pay is good.",
};

/**
 * A fresh serial for a contract's id (AW-350). Counting the contract list repeated ids once stale offers were
 * dropped, and two boards could hold the same job id. A save without the counter starts above every id it has.
 */
export function nextContractSerial(state: GameState): number {
  if (state.contractSerial === undefined) {
    const used = (state.contracts ?? []).map((c) => Number(/(\d+)$/.exec(c.id)?.[1] ?? 0));
    state.contractSerial = Math.max(state.contracts?.length ?? 0, ...used);
  }
  return ++state.contractSerial;
}

/**
 * Saves made before AW-350 can hold two contracts with one id. Give the later copy a new one, or the offered copy if
 * only one of them is still an offer (nothing else points at an offer).
 */
export function dedupeContractIds(state: GameState): void {
  const seen = new Map<string, Contract>();
  for (const c of state.contracts ?? []) {
    const first = seen.get(c.id);
    if (!first) {
      seen.set(c.id, c);
      continue;
    }
    const rename = first.status === "offered" && c.status !== "offered" ? first : c;
    if (rename === first) seen.set(c.id, c);
    rename.id = `${rename.id.replace(/-?\d+$/, "")}-${nextContractSerial(state)}`;
    seen.set(rename.id, rename);
  }
}

export function deliveryContract(rng: Rng, now: number, serial: number): Contract {
  const [commodity, clan] = rng.weighted(DEMAND.map(([c, clanId, w]) => [[c, clanId] as const, w] as const));
  const price = COMMODITIES[commodity].basePrice;
  const tonnes = Math.max(10, Math.round(Math.min(150, rng.range(5_000, 12_000) / price) / 10) * 10);
  return {
    id: `deliver-${serial}`,
    clan,
    kind: "deliver",
    title: `${CLAN_NAMES[clan]}: ${tonnes} t of ${COMMODITIES[commodity].name.toLowerCase()}`,
    text: DELIVERY_FLAVOR[clan],
    commodity,
    tonnes,
    // A premium on the goods plus a haulage fee per tonne, so bulk jobs (iron, copper, ice) pay for the hold space.
    reward: Math.round((tonnes * (price * rng.range(1.3, 1.6) + HAULAGE_PER_T) + 1_000) / 50) * 50,
    durationDays: rng.int(180, 320),
    deadline: null,
    status: "offered",
  };
}

/** A private offer for a Preferred Captain: half again as large, and paid well above the board. */
export function exclusiveContract(rng: Rng, serial: number): Contract {
  const base = deliveryContract(rng, 0, serial);
  const tonnes = Math.round(((base.tonnes ?? 10) * 1.5) / 10) * 10;
  return {
    ...base,
    id: `private-${serial}`,
    title: `Private: ${base.title.replace(/\d+ t/, `${tonnes} t`)}`,
    text: `${base.text} Offered to you alone; it never reached the public board.`,
    tonnes,
    reward: Math.round((base.reward * 1.5 * 1.3) / 50) * 50,
    exclusive: true,
  };
}

const worldCache = new Map<string, World>();
/** A cached World for sim code that only has the state (the UI and actions pass theirs in). */
export function worldFor(seed: number, gen: number): World {
  const key = `${seed}:${gen}`;
  let w = worldCache.get(key);
  if (!w) {
    w = new World(seed, gen);
    worldCache.clear();
    worldCache.set(key, w);
  }
  return w;
}

/**
 * Helm always has charting work: survey two worlds of a charted system from orbit. No landing or
 * mining needed, and it pays the fuel there and back with something over, so a captain who's
 * down on their luck always has a way to earn. One on the board at a time.
 */
export function standingSurvey(state: GameState, rng: Rng, serial: number): Contract | null {
  const world = worldFor(state.seed, state.worldGen ?? 1);
  const surveyed = new Set(state.surveyedBodies ?? []);
  const claimed = new Set((state.contracts ?? []).filter((c) => c.status === "active" || c.status === "offered").flatMap((c) => c.surveyBodyIds ?? []));
  const all = world.galaxy.systems
    .filter((s) => s.charted)
    .map((s) => ({ s, bodies: world.system(s.id).bodies.filter((b) => b.regions > 0 && !surveyed.has(b.id) && !claimed.has(b.id)) }))
    .filter((o) => o.bodies.length >= 2);
  // Prefer systems one fold from the Intrepid; farther ones only when nothing nearer is left.
  const range = effectiveStats(state).foldRangeLy;
  const near = all.filter((o) => distanceLy(world.galaxy, "intrepid", o.s.id) <= range);
  const options = near.length > 0 ? near : all;
  if (options.length === 0) return null;
  const { s, bodies } = rng.pick(options);
  const targets = bodies.slice(0, 2);
  const ly = distanceLy(world.galaxy, "intrepid", s.id);
  // Round-trip fold fuel for the starter freighter (about 2 units per ly each way), with margin.
  const fuelCost = 4 * ly * fuelPriceFor(state);
  return {
    id: `survey-${serial}`,
    clan: "helm",
    kind: "survey",
    title: `Helm: finish the ${s.name} charts`,
    text: `Helm pays steady money for orbital surveys. Fly detailed surveys of ${targets.map((b) => b.name).join(" and ")}. No landing needed.`,
    surveyBodyIds: targets.map((b) => b.id),
    reward: Math.round((fuelCost * 1.5 + 2_000) / 50) * 50,
    durationDays: 180,
    deadline: null,
    status: "offered",
  };
}

/**
 * Gas jobs, sized to what probes bring back (about 1-2.5 t of a given gas per good dive, so three
 * or four dives a job), with a per-tonne dive fee on top of the goods: probe dives cost hours and
 * risk a probe, and cheap gases (methane) would otherwise never pay for the dives (AW-157).
 */
const GAS_DEMAND: readonly (readonly [GasId, ClanId, number, [number, number], number])[] = [
  ["deuterium", "lyceum", 40, [3, 6], 200],
  ["xenon", "midshipmen", 30, [2, 5], 200],
  ["helium3", "exchange", 15, [1, 3], 0],
  ["methane", "diggers", 15, [3, 6], 600],
];

/** What a gas delivery pays: a premium on the goods plus the dive fee. */
export function gasDeliveryReward(gas: GasId, tonnes: number): number {
  const fee = GAS_DEMAND.find((d) => d[0] === gas)?.[4] ?? 0;
  return Math.round((tonnes * (COMMODITIES[gas].basePrice * 1.6 + fee) + 800) / 50) * 50;
}

const GAS_FLAVOR: Partial<Record<ClanId, string>> = {
  lyceum: "The Lyceum's fusion trials need heavy hydrogen, and they need it before the next council review.",
  midshipmen: "The Midshipmen are testing ion drives and burning through propellant faster than anyone budgeted.",
  exchange: "The Exchange is cornering the helium-3 market before anyone else works out what it's for.",
  diggers: "The Diggers' plastics works runs on methane, and the last shipment was short.",
};

function isGas(id: CommodityId | undefined): boolean {
  return id !== undefined && (GAS_IDS as readonly string[]).includes(id);
}

/** A gas delivery: probe work, paid above market (and a way around the thin gas markets). */
export function gasDeliveryContract(rng: Rng, serial: number): Contract {
  const [gas, clan, , range] = rng.weighted(GAS_DEMAND.map((d) => [d, d[2]] as const));
  const tonnes = rng.int(range[0], range[1]);
  return {
    id: `gas-${serial}`,
    clan,
    kind: "deliver",
    title: `${CLAN_NAMES[clan]}: ${tonnes} t of ${COMMODITIES[gas].name.toLowerCase()}`,
    text: GAS_FLAVOR[clan] ?? "",
    commodity: gas,
    tonnes,
    reward: gasDeliveryReward(gas, tonnes),
    durationDays: rng.int(180, 300),
    deadline: null,
    status: "offered",
  };
}

const PROBE_SURVEY_PAY = [0, 1_500, 3_500, 6_000, 9_000];

/** The deepest band the captain has profiled this giant to with a probe that came back (0: never). */
export function deepestProfile(state: GameState, bodyId: string): number {
  return (state.probeHistory ?? []).reduce((d, h) => (h.bodyId === bodyId && h.outcome !== "lost" ? Math.max(d, h.depth) : d), 0);
}

/**
 * An atmospheric survey: dive a named giant to a depth band and bring the probe back. Never one the
 * captain has already profiled that deep (AW-248), so the board only asks for data they don't have.
 */
export function probeSurveyContract(state: GameState, rng: Rng, serial: number): Contract | null {
  const world = worldFor(state.seed, state.worldGen ?? 1);
  const range = effectiveStats(state).foldRangeLy;
  const maxDepth = Math.max(2, effectiveStats(state).probeMaxDepth);
  const giants = world.galaxy.systems
    .filter((s) => s.charted && distanceLy(world.galaxy, "intrepid", s.id) <= range)
    .flatMap((s) => world.system(s.id).bodies.filter((b) => b.kind === "gasGiant" || b.kind === "iceGiant").map((b) => ({ s, b })))
    .filter(({ b }) => deepestProfile(state, b.id) < maxDepth);
  if (giants.length === 0) return null;
  const { s, b } = rng.pick(giants);
  const depth = rng.int(Math.max(2, deepestProfile(state, b.id) + 1), maxDepth);
  const ly = distanceLy(world.galaxy, "intrepid", s.id);
  const clan: ClanId = rng.chance(0.6) ? "lyceum" : "helm";
  const band = ["", "cloud tops", "middle decks", "deep layers", "abyss"][depth];
  return {
    id: `probe-${serial}`,
    clan,
    kind: "probe",
    title: `${CLAN_NAMES[clan]}: profile ${b.name} down to the ${band}`,
    text: `${clan === "lyceum" ? "The Lyceum wants" : "Helm wants"} a full atmospheric profile of ${b.name} in ${s.name}, down to the ${band}. The probe has to come back for the data to count.`,
    bodyId: b.id,
    depth,
    reward: Math.round((PROBE_SURVEY_PAY[depth] ?? 0) + 250 * ly),
    durationDays: rng.int(200, 320),
    deadline: null,
    status: "offered",
  };
}

/** What a delivery contract pays per tonne on top of the goods' value: it's hold space you could fill with ore. */
export const HAULAGE_PER_T = 35;

/** Expire overdue contracts and post new deliveries now and then. Called as time passes. */
export function tickContracts(state: GameState): void {
  state.contracts ??= [];
  for (const c of state.contracts) {
    // A specimen job nobody's taken, that the worlds it names can no longer fill, comes off the board (AW-319).
    // Checked once the ship's off the ground, not at every step of a rover's drive.
    if (c.status === "offered" && c.kind === "specimens" && state.location.kind !== "surface" && !c.starter && !specimenJobPossible(state, worldFor(state.seed, state.worldGen ?? 1), c)) {
      c.status = "withdrawn";
      continue;
    }
    if (c.status === "active" && c.deadline !== null && state.time > c.deadline) {
      c.status = "failed";
      // Favors Owed (comms): each clan lets one lapse slide.
      if (hasPerk(state, "favors-owed") && !(state.favorsUsed ?? []).includes(c.clan)) {
        state.favorsUsed = [...(state.favorsUsed ?? []), c.clan];
        state.journal.push({ t: state.time, kind: "info", text: `Contract lapsed: "${c.title}". ${CLAN_NAMES[c.clan]} let it slide, this once: your comms officer called in a favor.` });
        continue;
      }
      state.journal.push({ t: state.time, kind: "warning", text: `Contract lapsed: "${c.title}". ${CLAN_NAMES[c.clan]} won't forget it.` });
      bondClan(state, c.clan, -4);
      changeRep(state, c.clan, REP_LAPSE, `Let "${c.title}" lapse`);
      cheerAll(state, -2);
    }
  }
  state.nextContractAt ??= state.time + 40 * DAY;
  while (state.time >= state.nextContractAt) {
    const rng = new Rng(state.rngState);
    const offered = state.contracts.filter((c) => c.status === "offered" && !c.postedAt).length;
    if (offered < 4) {
      const serial = nextContractSerial(state);
      const job = deliveryContract(rng, state.time, serial);
      // A hostile clan won't post work for you (AW-22).
      if (!clanRefuses(state, job.clan)) state.contracts.push(job);
    }
    // Helm's standing survey work: one on the board at all times, so there's always a way to earn.
    const hasSurvey = state.contracts.some((c) => c.kind === "survey" && !c.starter && !c.obligation && (c.status === "offered" || c.status === "active"));
    if (!hasSurvey) {
      const survey = standingSurvey(state, rng, nextContractSerial(state));
      if (survey && !clanRefuses(state, survey.clan)) state.contracts.push(survey);
    }
    // Passenger runs to the clans' outposts (AW-23): one on the board at a time.
    const hasPassengers = state.contracts.some((c) => c.kind === "passengers" && (c.status === "offered" || c.status === "active"));
    if (!hasPassengers && rng.chance(0.5)) {
      const job = passengerJob(state, worldFor(state.seed, state.worldGen ?? 1), rng, nextContractSerial(state));
      if (job && !clanRefuses(state, job.clan)) state.contracts.push(job);
    }
    // The Lyceum's specimen work (AW-242): one job at a time, and only one it knows can be done.
    const hasSpecimenJob = state.contracts.some((c) => c.kind === "specimens" && !c.starter && (c.status === "offered" || c.status === "active"));
    if (!hasSpecimenJob && !clanRefuses(state, "lyceum") && rng.chance(0.6)) {
      const job = specimenJob(state, worldFor(state.seed, state.worldGen ?? 1), rng, nextContractSerial(state));
      if (job) state.contracts.push(job);
    }
    // Preferred Captain (comms): now and then a clan offers private work, bigger and better paid.
    if (hasPerk(state, "preferred-captain") && rng.chance(0.5) && !state.contracts.some((c) => c.status === "offered" && c.exclusive)) {
      state.contracts.push(exclusiveContract(rng, nextContractSerial(state)));
    }
    state.nextContractAt += rng.range(30, 60) * DAY;
    state.rngState = rng.state;
  }
  // Once there's a probe bay aboard, there's always a probe job on the board.
  if (effectiveStats(state).probeCapacity > 0) {
    const probeWork = state.contracts.some(
      (c) => (c.kind === "probe" || (c.kind === "deliver" && isGas(c.commodity))) && (c.status === "offered" || c.status === "active"),
    );
    if (!probeWork) {
      const rng = new Rng(state.rngState);
      const job = rng.chance(0.5) ? probeSurveyContract(state, rng, nextContractSerial(state)) : gasDeliveryContract(rng, nextContractSerial(state));
      if (job && !clanRefuses(state, job.clan)) state.contracts.push(job);
      state.rngState = rng.state;
    }
  }
}

export interface ContractProgress {
  have: number;
  need: number;
  ready: boolean;
  label: string;
}

export function contractProgress(state: GameState, c: Contract): ContractProgress {
  switch (c.kind) {
    case "deliver": {
      // Concentrate counts at its ore equivalent (AW-18).
      const have = oreEquivalent(state, c.commodity as CommodityId);
      const need = c.tonnes ?? 0;
      return { have, need, ready: have >= need - 0.05, label: `${Math.floor(have)} / ${need} t aboard` };
    }
    case "specimens": {
      const rover = state.location.kind === "surface" ? state.location.rover?.specimens : undefined;
      const aboard = contractSpecimens(state.ship.specimens, c);
      const have = aboard + contractSpecimens(rover, c);
      const need = c.count ?? 0;
      // Only samples in the ship's racks can be turned in.
      return { have, need, ready: aboard >= need, label: `${have} / ${need} ${c.species ? c.species : "samples"} collected` };
    }
    case "probe": {
      // Any recovered dive that deep counts, even one flown before signing (AW-248): the data is the data.
      const done = deepestProfile(state, c.bodyId ?? "") >= (c.depth ?? 1);
      return { have: done ? 1 : 0, need: 1, ready: done, label: done ? "profile taken, probe recovered" : "dive not yet flown" };
    }
    case "passengers": {
      const there = !!c.turnInAt && currentOutpost(state)?.id === c.turnInAt;
      const n = c.passengers ?? 0;
      return { have: there ? 1 : 0, need: 1, ready: there, label: there ? `${n} passengers ready to set down` : `${n} passengers aboard` };
    }
    case "raid": {
      const have = Math.max(0, (state.stats.merchantsTaken ?? 0) - (c.takenAtStart ?? 0));
      const need = c.count ?? 1;
      return { have: Math.min(have, need), need, ready: have >= need, label: `${Math.min(have, need)} / ${need} merchant ships taken` };
    }
    case "prize": {
      const taken = !!c.prizeTaken;
      return { have: taken ? 1 : 0, need: 1, ready: taken, label: taken ? "convoy taken" : "the convoy hasn't been taken" };
    }
    case "smuggle": {
      const there = c.smuggledIn === true && (c.turnInAt ? currentOutpost(state)?.id === c.turnInAt : state.location.kind === "intrepid");
      return { have: there ? 1 : 0, need: 1, ready: there, label: c.smuggledIn ? "past the inspectors: hand it in here" : `${c.crates ?? 0} crates aboard` };
    }
    case "breakout": {
      const done = !!c.brokenOut;
      return { have: done ? 1 : 0, need: 1, ready: done, label: done ? "they're free" : "still held" };
    }
    case "hunt": {
      const have = Math.max(0, (state.stats.raidersBeaten ?? 0) - (c.beatenAtStart ?? 0));
      const need = c.count ?? 1;
      return { have: Math.min(have, need), need, ready: have >= need, label: `${Math.min(have, need)} / ${need} raiders beaten` };
    }
    case "survey": {
      const ids = c.surveyBodyIds ?? [];
      const have = ids.filter((id) => state.surveyedBodies.includes(id)).length;
      return { have, need: ids.length, ready: have >= ids.length, label: `${have} / ${ids.length} worlds surveyed` };
    }
  }
}

function findContract(state: GameState, id: string): Contract | undefined {
  return (state.contracts ?? []).find((c) => c.id === id);
}

export function acceptContract(state: GameState, id: string): Result<Contract> {
  const c = findContract(state, id);
  if (!c || c.status !== "offered") return fail("That contract isn't on offer.");
  const here = contractSignedHere(state, c);
  if (!here.ok) return here;
  // Passengers board when you sign, and need the hold space (AW-23).
  if (c.kind === "passengers") {
    const free = effectiveStats(state).cargoCapacityT - cargoTonnes(state.ship.cargo);
    const need = (c.passengers ?? 0) * PASSENGER_T;
    if (free < need) return fail(`They need ${need} t of hold; you have ${Math.floor(Math.max(0, free))} t free.`);
  }
  if (c.kind === "hunt") c.beatenAtStart = state.stats.raidersBeaten ?? 0;
  if (c.kind === "raid") c.takenAtStart = state.stats.merchantsTaken ?? 0;
  // Smuggled crates take hold space while they're aboard (AW-297).
  if (c.kind === "smuggle") {
    const free = effectiveStats(state).cargoCapacityT - cargoTonnes(state.ship.cargo) - cratesAboardT(state);
    const need = (c.crates ?? 0) * CRATE_T;
    if (free < need) return fail(`The crates need ${need} t of hold; you have ${Math.floor(Math.max(0, free))} t free.`);
  }
  if ((state.contracts ?? []).filter((x) => x.status === "active").length >= 4) return fail("You can hold at most 4 active contracts.");
  c.status = "active";
  c.acceptedAt = state.time;
  // Extensions (comms): the clans allow a quarter more time.
  c.deadline = state.time + c.durationDays * DAY * (hasPerk(state, "extensions") ? 1.25 : 1);
  state.journal.push({ t: state.time, kind: "trade", text: `Signed with ${CLAN_NAMES[c.clan]}: "${c.title}". ${c.durationDays} days to deliver.` });
  // Experience comes when the job is done, not when it's signed.
  return ok(c);
}

/**
 * The non-credit upsides of finishing a contract, as short phrases for the card: experience for the
 * comms officer and captain, loyalty with officers from the clan (or plain goodwill if none are aboard),
 * the crew's spirits, and Helm's goodwill when it's an obligation. Mirrors what completeContract grants.
 */
export function contractBenefits(state: GameState, c: Contract): string[] {
  const out = ["comms and captain experience"];
  const kin = (state.crew ?? []).filter((m) => m.clan === c.clan);
  out.push(kin.length > 0 ? `+loyalty with ${kin.map((m) => m.name).join(", ")}` : `+goodwill with ${CLAN_NAMES[c.clan]}`);
  out.push(`+standing with ${CLAN_NAMES[c.clan]}`);
  out.push("the crew's spirits");
  if (c.obligation) out.push("keeps Helm's goodwill");
  return out;
}

/** What a contract pays on completion: its reward, plus the comms officer's haggling. */
export function contractPayout(state: GameState, c: Contract): number {
  // Clan standing (AW-22): friends pay more, cool clans less. A clan that's turned hostile still pays what it owes, grudgingly.
  const standing = repPayMult(state, c.clan) || TIER_INFO.cool.pay;
  return Math.round((c.reward * crewBonuses(state).contractPay * standing) / 10) * 10;
}

export function completeContract(state: GameState, id: string): Result<number> {
  const c = findContract(state, id);
  if (!c || c.status !== "active") return fail("That contract isn't active.");
  const here = contractTurnInHere(state, c);
  if (!here.ok) return here;
  const progress = contractProgress(state, c);
  if (!progress.ready) return fail(`Not yet: ${progress.label}.`);

  if (c.kind === "deliver") takeOreEquivalent(state, c.commodity as CommodityId, c.tonnes ?? 0);
  if (c.kind === "specimens") {
    let left = c.count ?? 0;
    const specimens = state.ship.specimens ?? {};
    for (const key of Object.keys(specimens)) {
      if (left <= 0 || !specimenFits(c, key)) continue;
      const take = Math.min(left, specimens[key] ?? 0);
      specimens[key] = (specimens[key] ?? 0) - take;
      if ((specimens[key] ?? 0) <= 0) delete specimens[key];
      left -= take;
    }
  }
  c.status = "done";
  state.stats.contractsDone = (state.stats.contractsDone ?? 0) + 1;
  let pay = contractPayout(state, c);
  // A species the Lyceum hadn't catalogued earns its first-specimen bonus, as a sale would.
  if (c.species && !state.catalogedSpecies.includes(c.species)) {
    state.catalogedSpecies.push(c.species);
    pay += NEW_SPECIES_BONUS;
  }
  c.paid = pay;
  state.credits += pay;
  state.stats.earned += pay;
  state.journal.push({ t: state.time, kind: "trade", text: `Contract fulfilled: "${c.title}". ${CLAN_NAMES[c.clan]} paid ${pay.toLocaleString()} cr.` });
  awardXp(state, "comms", 33);
  awardXp(state, "captain", 25);
  bondClan(state, c.clan, 4);
  changeRep(state, c.clan, contractRepGain(c.reward), `Delivered "${c.title}"`);
  cheerAll(state, 2);
  return ok(pay);
}

/**
 * Active delivery contracts for a good, and how many tonnes each still needs beyond what's aboard
 * (ore counts its concentrate). For the "haul up to" choices on a deposit (playtest 12).
 */
export function deliveryShortfalls(state: GameState, commodity: CommodityId): { contract: Contract; short: number }[] {
  const have = oreEquivalent(state, commodity);
  return (state.contracts ?? [])
    .filter((c) => c.status === "active" && c.kind === "deliver" && c.commodity === commodity)
    .map((contract) => ({ contract, short: Math.max(0, Math.ceil((contract.tonnes ?? 0) - have)) }))
    .filter((x) => x.short > 0);
}
