/**
 * A pirate's life, phase 1 (AW-297): hunting merchants, the law finding out, outlaw status, the Exchange's enforcers,
 * hailing the Intrepid from outside, and the Freebooters' tow. The battle itself is combat.ts's, with a merchant or an
 * enforcer in the raider's seat (Encounter.kind).
 *
 * Witnesses: an attack is reported when the victim gets away, when it happens under Helm's eye (a home star, or a
 * system with a Helm patrol station), or, now and then, when a distress call gets out even from a clean takedown.
 * Outlaw: Helm hostile. The Intrepid won't let an outlaw dock: they stand off and hail it, to pay down the note or pay
 * the fine that clears their name. The note stops auto-debiting but keeps growing, and enforcers come to collect.
 * A stranded outlaw gets a Freebooter tow to a den; with no den to take them, a Helm patrol hauls them in (fined).
 */
import { COMMODITIES, GAS_IDS, ORE_IDS, type CommodityId } from "../data/commodities";
import { BASE_COMBAT, ENFORCER, ENFORCER_CAPTAINS, MERCHANT_CAPTAINS, MERCHANTS, type MerchantTemplate } from "../data/combat";
import { CONVOY, CONVOY_DAILY, convoyHere, convoyTaken } from "./denjobs";
import { CLAN_NAMES, type ClanId } from "../data/ship";
import { addCargo, cargoTonnes } from "./ship";
import { sellPrice } from "./economy";
import { playerSide, RAID_FADE_END_LY, RAID_FADE_START_LY, sidePower, xpSnapshot, type CombatSide, type Encounter, type Prize } from "./combat";
import { awardXp } from "./crew";
import { INTREPID_POS } from "./galaxy";
import { knownOutposts, outposts, type Outpost } from "./outposts";
import { effectiveStats } from "./perks";
import { changeRep, clanRefuses, reputation, tierOf } from "./reputation";
import { fail, ok, type Result } from "./result";
import { advanceTime, log, withRng, type GameState } from "./state";
import { DAY, dist, type Vec2 } from "./units";
import type { World } from "./world";

// --- outlaws ------------------------------------------------------------------------------------

/** An outlaw: Helm, the law aboard the Intrepid, wants nothing more to do with you. */
export function isOutlaw(state: GameState): boolean {
  return tierOf(state, "helm") === "hostile";
}

/** What a reported attack costs: with Helm, the Exchange, and the clan whose ship it was. The dens hear about it too. */
export const REPORT_REP = { helm: -15, exchange: -10, victim: -10, freebooters: 3 } as const;
/** A clean takedown nobody reported: the dens still hear the story. */
export const QUIET_FREEBOOTER_REP = 2;
/** Even a clean takedown leaves a chance a distress call got out and named you. */
export const DISTRESS_CHANCE = 0.15;

/** Does Helm see what happens in this system? Its home stars, and any system with a Helm patrol station. */
export function helmWatches(world: World, systemId: string): boolean {
  const sys = world.galaxy.systems.find((s) => s.id === systemId);
  return !!sys?.home || outposts(world).some((o) => o.clan === "helm" && o.systemId === systemId);
}

/** The law hears of an attack: standing falls with Helm, the Exchange and the victim's clan. Returns the journal line. */
export function reportAttack(state: GameState, e: Pick<Encounter, "raiderName" | "victimClan">, why: string): string {
  changeRep(state, "helm", REPORT_REP.helm, `Attacked the ${e.raiderName}`);
  changeRep(state, "exchange", REPORT_REP.exchange, `Attacked the ${e.raiderName}`);
  if (e.victimClan && e.victimClan !== "exchange" && e.victimClan !== "helm") changeRep(state, e.victimClan, REPORT_REP.victim, `Attacked a ${CLAN_NAMES[e.victimClan]} ship`);
  changeRep(state, "freebooters", REPORT_REP.freebooters, `Took on the ${e.raiderName}`);
  state.piracy = { ...(state.piracy ?? { reported: 0, quiet: 0 }), reported: (state.piracy?.reported ?? 0) + 1 };
  const text = `${why} Helm has your name for the attack on the ${e.raiderName}.${isOutlaw(state) ? " You're an outlaw now: the Intrepid won't let you dock." : ""}`;
  log(state, "warning", text);
  return text;
}

/**
 * Settle the law's side of a merchant fight. `how`: they surrendered (won), got away (fled), or you broke it off.
 * Returns what to add to the result's text.
 */
export function settlePiracy(state: GameState, e: Encounter, how: "won" | "fled" | "broke off"): string {
  const watched = !!e.witnessed;
  if (how !== "won") return reportAttack(state, e, how === "fled" ? `The ${e.raiderName} got away and called it in.` : `You broke off; the ${e.raiderName} limps away to tell the tale.`);
  if (watched) return reportAttack(state, e, "A Helm patrol saw the whole thing.");
  // A merchant that struck to your terms (AW-307) keeps its transmitter: whether they call it in depends on how hard you squeezed.
  if (e.terms) {
    if (withRng(state, (rng) => rng.next()) < SURRENDER_REPORT[e.terms]) return reportAttack(state, e, `Captain ${e.captain} called it in the moment you were out of range.`);
    changeRep(state, "freebooters", QUIET_FREEBOOTER_REP, `Took the ${e.raiderName} quietly`);
    state.piracy = { ...(state.piracy ?? { reported: 0, quiet: 0 }), quiet: (state.piracy?.quiet ?? 0) + 1 };
    return `Captain ${e.captain} keeps the terms and keeps quiet: better a light hold than a second visit.`;
  }
  if (withRng(state, (rng) => rng.next()) < DISTRESS_CHANCE) return reportAttack(state, e, "Their distress call got out before you jammed it.");
  changeRep(state, "freebooters", QUIET_FREEBOOTER_REP, `Took the ${e.raiderName} quietly`);
  state.piracy = { ...(state.piracy ?? { reported: 0, quiet: 0 }), quiet: (state.piracy?.quiet ?? 0) + 1 };
  return "No witnesses, and their transmitter is slag: nobody will hear of it.";
}

// --- surrender on terms (AW-307) -------------------------------------------------------------------

export type SurrenderTerms = "generous" | "typical" | "harsh";
export const SURRENDER_TERMS: SurrenderTerms[] = ["generous", "typical", "harsh"];

/** The share of their hold each set of terms asks for, against a ship as strong as theirs. */
const TERMS_SHARE: Record<SurrenderTerms, number> = { generous: 0.35, typical: 0.5, harsh: 0.7 };
/** How likely each is to be taken, against a ship as strong as theirs. */
const TERMS_ACCEPT: Record<SurrenderTerms, number> = { generous: 0.75, typical: 0.55, harsh: 0.3 };
/** They keep their transmitter: the chance they call it in afterwards. Harsh terms leave them angry. */
export const SURRENDER_REPORT: Record<SurrenderTerms, number> = { generous: 0.2, typical: 0.3, harsh: 0.45 };

export interface TermsQuote {
  terms: SurrenderTerms;
  /** Share of their hold handed over. */
  share: number;
  /** Chance they accept. */
  accept: number;
  /** Chance they report it afterwards (1 under Helm's eye). */
  report: number;
}

/**
 * What each set of terms would get from the merchant at contact: the stronger your ship against theirs, the bigger the
 * share any terms ask for and the likelier they're taken. A nervy captain gives in more easily.
 */
export function surrenderQuotes(state: GameState): TermsQuote[] {
  const e = state.encounter;
  if (!e || e.kind !== "merchant") return [];
  const edge = Math.log2(sidePower(playerSide(state)) / sidePower(e.enemy));
  const shareMult = Math.min(1.3, Math.max(0.7, 0.85 + 0.15 * edge));
  return SURRENDER_TERMS.map((terms) => ({
    terms,
    share: Math.min(0.85, Math.round(TERMS_SHARE[terms] * shareMult * 100) / 100),
    accept: Math.min(0.95, Math.max(0.05, TERMS_ACCEPT[terms] + 0.15 * edge + (e.nerve - 0.5) * 0.4)),
    report: e.witnessed ? 1 : SURRENDER_REPORT[terms],
  }));
}

// --- hunting merchants -----------------------------------------------------------------------------

/**
 * A hunt (AW-297): lie in wait in the lanes for up to a week. Systems are vast and traffic is thin, so each day there's
 * only a chance a merchant worth taking comes within reach; the watch ends when one does, or the week is out.
 */
export const HUNT_MAX_DAYS = 7;
/** After an attack, word spreads and merchants keep out of that system's lanes this long. */
export const LANE_QUIET_DAYS = 60;

/** When a system's lanes fill up again after an attack there (0: they're busy now). */
export function lanesQuietUntil(state: GameState, systemId: string): number {
  const until = state.piracy?.lanesQuiet?.[systemId] ?? 0;
  return until > state.time ? until : 0;
}

/** Word of an attack spreads: merchants avoid this system's lanes for a while. */
export function quietLanes(state: GameState, systemId: string): void {
  const p = (state.piracy ??= { reported: 0, quiet: 0 });
  p.lanesQuiet = { ...(p.lanesQuiet ?? {}), [systemId]: state.time + LANE_QUIET_DAYS * DAY };
}
/** A day's chance of a merchant in the lanes: busiest at the charted stars, thinning out with distance from the Intrepid. */
const HUNT_TRAFFIC = { charted: 0.3, uncharted: 0.2 } as const;

/** Chance a day's watch finds a merchant worth taking in this system (none at the home stars: Helm patrols them). */
export function laneTraffic(world: World, systemId: string): number {
  const sys = world.galaxy.systems.find((s) => s.id === systemId);
  if (!sys || sys.home) return 0;
  if (sys.charted) return HUNT_TRAFFIC.charted;
  const ly = dist(sys.pos, INTREPID_POS);
  const fade = Math.max(0, Math.min(1, (RAID_FADE_END_LY - ly) / (RAID_FADE_END_LY - RAID_FADE_START_LY)));
  return HUNT_TRAFFIC.uncharted * fade;
}

/** The chance a week's watch turns up a merchant. */
export function weekOdds(world: World, systemId: string): number {
  return 1 - Math.pow(1 - laneTraffic(world, systemId), HUNT_MAX_DAYS);
}

/**
 * Real guns: more than the cargo-loader's cutting beam every freighter carries. A weapon fitted at a yard, or a
 * warship's own batteries. Hunting merchants needs them (AW-297), so a new captain doesn't stumble into it.
 */
export function hasRealGuns(state: GameState): boolean {
  const me = playerSide(state);
  return me.laser + me.kinetic > BASE_COMBAT.laser;
}

/** Why the captain can't go hunting here (empty if they can). */
export function huntBlockers(state: GameState, world: World): string[] {
  const loc = state.location;
  if (state.ending) return ["This career is over."];
  if (!hasRealGuns(state)) return ["Taking a ship needs real guns: a laser or kinetic battery, or a warship's own."];
  if (loc.kind !== "space") return [loc.kind === "surface" ? "Lift off first." : "Fold into a system first: merchants keep to the lanes."];
  if (state.encounter) return ["You have company already."];
  if (playerSide(state).damage.weapons >= 100) return ["Your guns are wrecked: get them repaired first."];
  if (helmWatches(world, loc.systemId)) return ["Helm patrols these lanes: no merchant here would let a strange ship near, and the patrol would be on you in hours."];
  if (laneTraffic(world, loc.systemId) <= 0) return ["Nobody trades out here: the lanes are empty."];
  // The convoy keeps its schedule, whatever the lanes have heard.
  if (lanesQuietUntil(state, loc.systemId) > 0 && !convoyHere(state, loc.systemId))
    return ["Word of your last attack got around: merchants are steering clear of this system for now."];
  return [];
}

function merchantSide(m: MerchantTemplate): CombatSide {
  return { hull: m.hull, hullMax: m.hull, laser: m.laser, kinetic: m.kinetic, shields: m.shields, speed: m.speed, damage: { drives: 0, weapons: 0, sensors: 0 } };
}

/**
 * Watch the lanes for a merchant, a day at a time for up to HUNT_MAX_DAYS. Found: the encounter opens at contact, to
 * take or let pass. Not found: the week is gone.
 */
export function huntMerchants(state: GameState, world: World): Result<{ found: boolean; text: string }> {
  const why = huntBlockers(state, world);
  if (why.length > 0) return fail(why[0] as string);
  const loc = state.location as Extract<GameState["location"], { kind: "space" }>;
  const chance = laneTraffic(world, loc.systemId);
  let days = 0;
  let seen = false;
  // A den's prize (AW-297): in its window, the convoy is the likelier find.
  let convoy: string | undefined;
  while (!seen && days < HUNT_MAX_DAYS) {
    advanceTime(state, DAY);
    days++;
    const job = convoyHere(state, loc.systemId);
    if (job && withRng(state, (rng) => rng.next() < CONVOY_DAILY)) {
      convoy = job.id;
      break;
    }
    seen = withRng(state, (rng) => rng.next() < chance);
  }
  if (convoy) return ok(startConvoy(state, world, loc.systemId, convoy, days));
  awardXp(state, "science", 4 * days);
  const found = withRng(state, (rng) => {
    if (!seen) return null;
    const m = rng.weighted(MERCHANTS.map((x) => [x, x.weight] as const));
    return { m, cap: rng.pick(MERCHANT_CAPTAINS), clan: rng.pick(m.clans) as ClanId, value: Math.round(rng.range(m.cargoValue[0], m.cargoValue[1])) };
  });
  if (!found) {
    const text = `A week watching the lanes: nothing worth taking came by. Ships passed, but none you could catch, or none worth the trouble.`;
    log(state, "info", text);
    return ok({ found: false, text });
  }
  const { m, cap, clan, value } = found;
  const sysName = world.galaxy.systems.find((s) => s.id === loc.systemId)?.name ?? "the system";
  const watched = helmWatches(world, loc.systemId);
  state.encounter = {
    kind: "merchant",
    stage: "contact",
    spottedFirst: true,
    raider: m.id,
    raiderName: m.name,
    captain: cap,
    bounty: 0,
    nerve: m.nerve,
    enemy: merchantSide(m),
    demand: 0,
    range: 2,
    turn: 0,
    talked: false,
    systemId: loc.systemId,
    victimClan: clan,
    cargoValue: value,
    witnessed: watched,
    xpStart: xpSnapshot(state),
    log: [
      `A ${CLAN_NAMES[clan]} ${m.name} under Captain ${cap} crosses the lanes of ${sysName}, riding low with a full hold (about ${value.toLocaleString()} cr at the Intrepid).` +
        (watched ? " A Helm patrol is in the system: anything you do here, they'll see." : " Nobody else on the scope."),
    ],
  };
  const text = `A ${m.name} on the scope.`;
  log(state, "info", `Hunting in ${sysName}: after ${days} day${days === 1 ? "" : "s"} in the lanes, a ${CLAN_NAMES[clan]} ${m.name} came within reach.`);
  return ok({ found: true, text });
}

/** The den's convoy turns up: the encounter opens at contact, like any merchant, but rich and escorted. */
function startConvoy(state: GameState, world: World, systemId: string, contractId: string, days: number): { found: boolean; text: string } {
  const m = CONVOY;
  const rolled = withRng(state, (rng) => ({ cap: rng.pick(MERCHANT_CAPTAINS), value: Math.round(rng.range(m.cargoValue[0], m.cargoValue[1])) }));
  const sysName = world.galaxy.systems.find((s) => s.id === systemId)?.name ?? "the system";
  state.encounter = {
    kind: "merchant",
    stage: "contact",
    spottedFirst: true,
    raider: m.id,
    raiderName: m.name,
    captain: rolled.cap,
    bounty: 0,
    nerve: m.nerve,
    enemy: merchantSide(m),
    demand: 0,
    range: 2,
    turn: 0,
    talked: false,
    systemId,
    victimClan: "exchange",
    cargoValue: rolled.value,
    witnessed: helmWatches(world, systemId),
    prizeContractId: contractId,
    xpStart: xpSnapshot(state),
    log: [
      `The convoy, right on the clerk's schedule: an Exchange freighter under Captain ${rolled.cap}, an escort riding close, holds worth about ${rolled.value.toLocaleString()} cr at the Intrepid.`,
    ],
  };
  log(state, "info", `Hunting in ${sysName}: after ${days} day${days === 1 ? "" : "s"}, the den's convoy came through.`);
  return { found: true, text: "The convoy is on the scope." };
}

/** A taken merchant's hold: goods worth about its cargo value at base prices, the valuable ones more often. */
export function merchantPrize(state: GameState, e: Encounter): Prize {
  return withRng(state, (rng) => {
    const loot: Partial<Record<CommodityId, number>> = {};
    const goods = [...ORE_IDS.filter((id) => id !== "waterIce"), ...GAS_IDS];
    const picks = rng.int(1, 3);
    const value = e.cargoValue ?? 8_000;
    for (let i = 0; i < picks; i++) {
      const id = rng.weighted(goods.map((g) => [g, Math.sqrt(COMMODITIES[g].basePrice)] as const));
      const t = Math.round((value / picks / COMMODITIES[id].basePrice) * 10) / 10;
      loot[id] = (loot[id] ?? 0) + t;
    }
    const m = MERCHANTS.find((x) => x.id === e.raider) ?? (e.raider === CONVOY.id ? CONVOY : undefined);
    return { salvage: 0, captainBounty: 0, loot, captives: m ? rng.int(m.crew[0], m.crew[1]) : 4, promising: [] };
  });
}

/** Load a merchant prize into the hold; returns what fit. */
/**
 * What to take from a prize's hold when it won't all fit (AW-303): the most valuable per tonne first, as much of each
 * as there's room for. The plunder screen starts from this, and the captain can change it.
 */
export function bestPlunder(state: GameState, p: Prize): Partial<Record<CommodityId, number>> {
  let room = Math.max(0, effectiveStats(state).cargoCapacityT - cargoTonnes(state.ship.cargo));
  const out: Partial<Record<CommodityId, number>> = {};
  const byValue = (Object.entries(p.loot) as [CommodityId, number][]).sort(([a], [b]) => sellPrice(state.market, b) - sellPrice(state.market, a));
  for (const [id, t] of byValue) {
    const take = Math.floor(Math.min(t, room) * 10) / 10;
    if (take > 0) out[id] = take;
    room -= take;
  }
  return out;
}

/** Load a prize's hold into yours: `picks` (tonnes of each), or the most valuable that fits. */
export function loadPlunder(state: GameState, p: Prize, picks?: Partial<Record<CommodityId, number>>): Partial<Record<CommodityId, number>> {
  const capacity = effectiveStats(state).cargoCapacityT;
  const loaded: Partial<Record<CommodityId, number>> = {};
  const want = picks ?? bestPlunder(state, p);
  for (const [id, t] of Object.entries(want) as [CommodityId, number][]) {
    const added = addCargo(state.ship.cargo, id, Math.max(0, Math.min(t, p.loot[id] ?? 0)), capacity);
    if (added > 0.05) loaded[id] = Math.round(added * 10) / 10;
  }
  state.stats.merchantsTaken = (state.stats.merchantsTaken ?? 0) + 1;
  return loaded;
}

/** A taken merchant that was a den's prize completes its job (AW-297). */
export function prizeSettled(state: GameState, e: Encounter): void {
  if (e.prizeContractId) convoyTaken(state, e.prizeContractId);
}

// --- the Exchange's enforcers ---------------------------------------------------------------------

/** An enforcer's chance of waiting as an outlaw folds out: more the longer the note has gone unpaid. */
export function enforcerChance(state: GameState): number {
  if (!isOutlaw(state) || state.loan.balance <= 0) return 0;
  return Math.min(0.35, 0.15 + 0.05 * (state.piracy?.unpaid ?? 0));
}

/** What the enforcers want: the installments that have gone unpaid (at least one). */
export function enforcerDemand(state: GameState): number {
  return Math.min(state.loan.balance, state.loan.payment * Math.max(1, state.piracy?.unpaid ?? 0));
}

/** An enforcer hails an outlaw folding out (called before the raiders get their roll). Returns its name, or null. */
export function maybeEnforcer(state: GameState, world: World, fromId: string): string | null {
  const chance = enforcerChance(state);
  if (chance <= 0) return null;
  const sys = world.galaxy.systems.find((s) => s.id === fromId);
  const rolled = withRng(state, (rng) => (rng.next() < chance ? rng.pick(ENFORCER_CAPTAINS) : null));
  if (!rolled) return null;
  const r = ENFORCER;
  const owed = enforcerDemand(state);
  state.encounter = {
    kind: "enforcer",
    stage: "hail",
    raider: r.id,
    raiderName: r.name,
    captain: rolled,
    bounty: 0,
    nerve: r.nerve,
    enemy: { hull: r.hull, hullMax: r.hull, laser: r.laser, kinetic: r.kinetic, shields: r.shields, speed: r.speed, damage: { drives: 0, weapons: 0, sensors: 0 } },
    demand: owed,
    range: 2,
    turn: 0,
    talked: false,
    systemId: fromId,
    xpStart: xpSnapshot(state),
    log: [
      `An ${r.name} drops out of the glare of ${sys?.name ?? "the star"}. Collector ${rolled} hails: "The Exchange has your note, Captain. ${owed.toLocaleString()} cr, now, or we take it out of your hold, and then out of your hide."`,
    ],
  };
  log(state, "warning", `An ${r.name} under Collector ${rolled} caught you leaving ${sys?.name ?? "the system"}: the Exchange wants ${owed.toLocaleString()} cr.`);
  return `An ${r.name}`;
}

/**
 * Pay the enforcers: credits toward the note first, then the hold makes up the rest at today's value.
 * Returns tonnes taken from the hold and credits paid.
 */
export function payEnforcers(state: GameState, holdValuePerT: (id: CommodityId) => number): { cr: number; tonnes: number } {
  const e = state.encounter as Encounter;
  const cr = Math.min(state.credits, e.demand);
  state.credits -= cr;
  state.loan.balance = Math.max(0, state.loan.balance - cr);
  let rest = e.demand - cr;
  let tonnes = 0;
  for (const [id, t] of Object.entries(state.ship.cargo) as [CommodityId, number][]) {
    if (rest <= 0) break;
    const per = Math.max(1, holdValuePerT(id));
    const take = Math.min(t, Math.ceil((rest / per) * 10) / 10);
    state.ship.cargo[id] = Math.round((t - take) * 10) / 10;
    if ((state.ship.cargo[id] ?? 0) <= 0.05) delete state.ship.cargo[id];
    tonnes += take;
    rest -= take * per;
    state.loan.balance = Math.max(0, state.loan.balance - Math.round(take * per));
  }
  if (state.piracy) state.piracy.unpaid = 0;
  return { cr, tonnes: Math.round(tonnes * 10) / 10 };
}

/** Beating an enforcer: no bounty, and the Exchange and Helm both take it badly. */
export function enforcerBeaten(state: GameState, e: Encounter): string {
  changeRep(state, "exchange", -12, `Fought off the ${e.raiderName}`);
  changeRep(state, "helm", -5, `Fought off the ${e.raiderName}`);
  changeRep(state, "freebooters", 3, `Fought off the ${e.raiderName}`);
  return "The Exchange won't forget it, and the note is still there.";
}

// --- standing off the Intrepid --------------------------------------------------------------------

/** How far off the Intrepid an outlaw holds station. */
export const STAND_OFF_LY = 0.7;
/** The fine that clears an outlaw's name with Helm: a base, and more for every reported attack. */
export const FINE_BASE = 5_000;
export const FINE_PER_REPORT = 3_000;
/** Where Helm's standing lands once the fine is paid: cool, but no longer hostile. */
export const PARDON_HELM_REP = -30;

/** Is the ship holding station off the Intrepid, barred from docking? */
export function offIntrepid(state: GameState): boolean {
  return state.location.kind === "deep" && !!state.location.offIntrepid;
}

/** An outlaw arriving at the Intrepid: the docking master won't take them, so they hold station outside. */
export function standOffIntrepid(state: GameState, ly: number): void {
  const pos: Vec2 = { x: INTREPID_POS.x + STAND_OFF_LY, y: INTREPID_POS.y };
  state.location = { kind: "deep", pos, offIntrepid: true };
  log(
    state,
    "warning",
    `Folded ${ly.toFixed(1)} ly to the Intrepid, but the docking master won't clear an outlaw. You hold station ${STAND_OFF_LY} ly off. You can hail them to pay down the note, or pay Helm's fine to clear your name.`,
  );
}

export function pardonFine(state: GameState): number {
  return FINE_BASE + FINE_PER_REPORT * (state.piracy?.reported ?? 0);
}

/** Pay Helm's fine over the comm: no longer an outlaw (Helm cool, not friendly), and free to dock. */
export function payPardon(state: GameState): Result<number> {
  if (!isOutlaw(state)) return fail("Helm has nothing against you.");
  if (!offIntrepid(state)) return fail("Hail the Intrepid from outside it: fold there first.");
  const fine = pardonFine(state);
  if (state.credits < fine) return fail(`The fine is ${fine.toLocaleString()} cr; you have ${state.credits.toLocaleString()}.`);
  state.credits -= fine;
  changeRep(state, "helm", PARDON_HELM_REP - reputation(state, "helm"), "Paid the fine for piracy");
  log(state, "trade", `Paid Helm's fine of ${fine.toLocaleString()} cr. Your name is cleared, if not forgotten: the Intrepid will let you dock.`);
  return ok(fine);
}

// --- a tow for outlaws -----------------------------------------------------------------------------

export const DEN_TOW_BASE_CR = 3_000;
export const DEN_TOW_CR_PER_LY = 400;
/** Fuel the Freebooters leave in the tanks at the den. */
export const DEN_TOW_FUEL = 20;

/** The den a Freebooter tow would take the ship to, and what it costs, or null if no den will. */
export function denTowTerms(state: GameState, world: World): { den: Outpost; cr: number; ly: number; minutes: number } | null {
  if (clanRefuses(state, "freebooters")) return null;
  const loc = state.location;
  if (loc.kind === "intrepid") return null;
  const from = loc.kind === "deep" ? loc.pos : world.galaxy.systems.find((s) => s.id === loc.systemId)?.pos;
  if (!from) return null;
  const dens = knownOutposts(state, world).filter((o) => o.clan === "freebooters");
  let best: { den: Outpost; ly: number } | null = null;
  for (const den of dens) {
    const sys = world.galaxy.systems.find((s) => s.id === den.systemId);
    if (!sys) continue;
    const ly = dist(from, sys.pos);
    if (!best || ly < best.ly) best = { den, ly };
  }
  if (!best) return null;
  return { den: best.den, ly: best.ly, cr: Math.round((DEN_TOW_BASE_CR + DEN_TOW_CR_PER_LY * best.ly) / 100) * 100, minutes: Math.round(DAY * (1 + 0.5 * best.ly)) };
}

/**
 * The Freebooters haul a stranded outlaw to their nearest den and leave a little fuel. They take credits, and what's
 * short comes out of their good will with you.
 */
export function callDenTow(state: GameState, world: World): Result<{ cr: number; den: string }> {
  const terms = denTowTerms(state, world);
  if (!terms) return fail("No den will send a tug for you.");
  const paid = Math.min(state.credits, terms.cr);
  state.credits -= paid;
  if (paid < terms.cr) changeRep(state, "freebooters", -8, "Towed on credit");
  advanceTime(state, terms.minutes);
  const { den } = terms;
  state.location = { kind: "surface", systemId: den.systemId, bodyId: den.bodyId, region: den.region, rover: null, ship: { ...den.pad }, globalCoords: true };
  if (!state.visitedSystems.includes(den.systemId)) state.visitedSystems.push(den.systemId);
  state.denCleared = den.systemId;
  state.denBarred = undefined;
  state.ship.fuel = Math.max(state.ship.fuel, Math.min(effectiveStats(state).fuelCapacity, DEN_TOW_FUEL));
  log(
    state,
    "travel",
    `A Freebooter tug hauled the ship ${terms.ly.toFixed(1)} ly to ${den.name} and left ${DEN_TOW_FUEL} units in the tanks. ` +
      (paid < terms.cr ? `You paid ${paid.toLocaleString()} of ${terms.cr.toLocaleString()} cr; they'll remember the rest.` : `${terms.cr.toLocaleString()} cr, cash.`),
  );
  return ok({ cr: paid, den: den.name });
}

/**
 * No den will help: a Helm patrol hauls the outlaw in. The fine goes on the Exchange note, their name is cleared,
 * and they're docked at the Intrepid. Nobody is left out here, even an outlaw.
 */
export function helmArrestTerms(state: GameState): { fine: number } {
  return { fine: pardonFine(state) * 1.5 };
}
