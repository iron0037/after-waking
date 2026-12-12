/**
 * The bridge between the simulation and the UI. A GameSession owns the GameState and World,
 * runs actions, autosaves, and tells subscribed components to re-render.
 *
 * Components never mutate GameState directly: they call session.act(...) with a sim action.
 */
import { useEffect, useReducer } from "preact/hooks";
import type { ArchiveTrigger } from "../data/archive";
import type { Station } from "../data/crew";
import type { ClanId } from "../data/ship";
import type { PeopleSettings, UniverseSettings } from "../sim/settings";
import type { ProbeDepth } from "../data/probes";
import { currentOutpost } from "../sim/outpostservices";
import { alienOutpostHere } from "../sim/aliens";
import { worldFor } from "../sim/contracts";
import { audio, noticeSound } from "./audio/engine";
import { combatSoundsFor, soundSchedule, soundSnapshot, soundsFor } from "./audio/triggers";
import {
  clueCard,
  clueCount,
  shatteredDreams,
  stripArrived,
  xpByStation,
  xpGained,
  xpLine,
  chooseProbeOption,
  deserialize,
  depthBand,
  levelForXp,
  migrateSurfaceCoords,
  newGame,
  serialize,
  World,
  type DiveResult,
  type AutoMode,
  type EncounterResult,
  type FlightTarget,
  type GameState,
  type Orders,
  type Result,
  reserveLog,
  newHomeHint,
  RELIC_STORY,
  type RelicId,
} from "../sim";

export const SAVE_KEY = "after-waking/save";

/** UI-only navigation; not saved. Which views are valid depends on state.location. */
export type View = "hub" | "starmap" | "system" | "surface" | "outpost" | "alien";

/** A long action is playing back as a time-lapse clock. */
export interface TimeLapse {
  from: number;
  to: number;
  startMs: number;
  durMs: number;
}

/** Actions that pass at least this many game minutes play a time-lapse (unless opted out). */
const TIMELAPSE_MIN_MINUTES = 4 * 60;

export interface ActOptions {
  /** Skip the time-lapse clock, for actions the screen already animates (flights, rover drives). */
  timelapse?: boolean;
}

/** A finished probe dive on its way to the debrief (UI only; the sim has already played it out). */
export interface ProbeReport {
  /** "signal": the link is gone and the ballast timer is running; "debrief": the result is in. */
  stage: "signal" | "debrief";
  bodyName: string;
  depth: ProbeDepth;
  bandName: string;
  km: number;
  choices: string[];
  result: DiveResult;
}

/** A finished raider encounter on its way to the debrief (UI only; the sim has already settled it). */
export interface EncounterDebrief {
  result: EncounterResult;
  raiderName: string;
  captain: string;
  /** Levels each station had when the encounter began (for "reached level N" in the debrief). */
  levelsBefore?: Partial<Record<Station, number>>;
  /** The whole exchange, oldest first. */
  log: string[];
}

export const DEFAULT_ORDERS: Orders = { helm: "hold", guns: "hull", engineering: "guns", comms: "quiet" };

export interface Notice {
  id: number;
  text: string;
  kind: "error" | "info" | "covenant";
}

/** A yes/no question in the game's own dialog (AW-323), not the browser's. */
export interface ConfirmRequest {
  title: string;
  text: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "danger";
  /** A text field (AW-340), e.g. a ship's name: its starting text, and what's wrong with a value (null when fine). */
  input?: { initial: string; maxLength?: number; validate?: (text: string) => string | null };
  /** Gets the field's text when there is one ("" otherwise). */
  onConfirm: (text: string) => void;
}

/** A story path moved on (AW-322): the card that says so. */
export interface StoryCard {
  path: "harrow" | "remnant" | "covenant";
  kicker: string;
  title: string;
  text: string;
  next: string | null;
}

/** What's in the save slot (AW-351): nothing, a game, or a save that can't be read (which isn't the same as empty). */
export type SaveSlot = { kind: "empty" } | { kind: "ok"; session: GameSession } | { kind: "broken"; reason: string; raw: string };

export class GameSession {
  view: View;
  /** Why the last autosave failed (AW-351), or null while saving works. */
  saveError: string | null = null;
  /** When the last autosave went through: the wall clock (ms) and the game clock. */
  lastSaved: { wall: number; time: number } | null = null;
  notices: Notice[] = [];
  timelapse: TimeLapse | null = null;
  /** Set while an animation (flight, rover drive) is playing; input should be ignored. */
  private animating = false;
  /** True while an animation or the time-lapse clock plays: input waits until the time has passed. */
  get busy(): boolean {
    return this.animating || this.timelapse !== null;
  }
  /** The dive that just ended, until the player closes the debrief. */
  probeReport: ProbeReport | null = null;
  /** The encounter that just ended, until the player closes the debrief. */
  encounterDebrief: EncounterDebrief | null = null;
  /** The star the captain was folding to when a raider hailed (so the debrief can offer to carry on). */
  pendingFold: string | null = null;
  /** The officers are playing the encounter out (AW-20): which way they lean, or null when the captain is in command. */
  autoCombat: AutoMode | null = null;
  /** A burn the captain asked to pick back up after a contact; the system screen starts it (animated) and clears this. */
  resumeRequest: FlightTarget | null = null;
  /** The last battle orders given: they carry over turn to turn. */
  orders: Orders = { ...DEFAULT_ORDERS };
  /** Whose perk tree is open (UI only; any screen can open it). */
  perkTree: Station | null = null;
  /** A question waiting on the captain (AW-323). */
  pendingConfirm: ConfirmRequest | null = null;
  /** A story beat waiting to be read (AW-322). */
  storyCard: StoryCard | null = null;
  /** Set by "go to the hiring hall"; the Hub picks it up (switching to the Crew tab and scrolling) and clears it. */
  hallRequested = false;
  /** Screens showing something the Archive explains (AW-24): trigger -> how many mounted components raise it. */
  private topics = new Map<ArchiveTrigger, number>();
  private listeners = new Set<() => void>();
  private noticeId = 0;

  constructor(
    public state: GameState,
    public world: World = new World(state.seed, state.worldGen ?? 1),
  ) {
    migrateSurfaceCoords(state, this.world);
    this.view = defaultView(state);
  }

  static fresh(seed: number, captainName?: string, clan?: ClanId, shipName?: string, face?: number, guidance = true, universe?: UniverseSettings, people?: PeopleSettings): GameSession {
    const session = new GameSession(newGame({ seed, captainName, clan, shipName, face, guidance, universe, people }));
    session.save();
    return session;
  }

  static load(): GameSession | null {
    const slot = GameSession.slot();
    return slot.kind === "ok" ? slot.session : null;
  }

  /** The save slot, telling an unreadable save apart from an empty slot (AW-351). */
  static slot(): SaveSlot {
    let json: string | null;
    try {
      json = localStorage.getItem(SAVE_KEY);
    } catch (e) {
      return { kind: "broken", reason: `Browser storage can't be read (${errorText(e)}).`, raw: "" };
    }
    if (!json) return { kind: "empty" };
    try {
      return { kind: "ok", session: new GameSession(deserialize(json)) };
    } catch (e) {
      return { kind: "broken", reason: errorText(e), raw: json };
    }
  }

  /** Run a sim action. Failures become an on-screen notice. Always re-renders and autosaves. */
  act<T>(fn: (state: GameState, world: World) => Result<T>, options: ActOptions = {}): Result<T> {
    const before = this.state.time;
    const soundBefore = soundSnapshot(this.state, this.world);
    const journalBefore = this.state.journal.length;
    const encounterBefore = this.state.encounter;
    const combatLogBefore = encounterBefore?.log.length ?? 0;
    const cluesBefore = clueCount(this.state);
    const leadsBefore = this.state.infamy?.leads.length ?? 0;
    const relicsBefore = this.state.aliens?.home?.returned.length ?? 0;
    const result = fn(this.state, this.world);
    // The strip-fleet reaching the Intrepid ends the career (AW-315), once any fight is over.
    if (stripArrived(this.state) && !this.state.ending && !this.state.encounter) shatteredDreams(this.state, this.world);
    // A new lead on Harrow's trail gets its own card (AW-322).
    if ((this.state.infamy?.leads.length ?? 0) > leadsBefore) {
      const page = reserveLog(this.state, this.world);
      const lead = page?.found.at(-1);
      if (page && lead) this.storyCard = { path: "harrow", kicker: `Harrow's Reserve · lead ${page.found.length} of ${page.total}`, title: lead.title, text: lead.text, next: page.next };
    }
    // A relic of the Velesh, brought home (AW-312): their history, a piece at a time.
    const returned = this.state.aliens?.home?.returned ?? [];
    if (returned.length > relicsBefore) {
      const id = returned[returned.length - 1] as RelicId;
      this.storyCard = {
        path: "remnant",
        kicker: `A New Home · relic ${returned.length} of 4`,
        title: RELIC_STORY[id].title,
        text: RELIC_STORY[id].text,
        next: newHomeHint(this.state, this.world)?.text ?? null,
      };
    }
    const encounterAfter = this.state.encounter;
    // An encounter that ended during this action: keep its story for the debrief.
    if (encounterBefore && !encounterAfter && this.state.lastEncounter) {
      this.encounterDebrief = {
        result: this.state.lastEncounter,
        raiderName: encounterBefore.raiderName,
        captain: encounterBefore.captain,
        levelsBefore: encounterBefore.xpStart ? Object.fromEntries(Object.entries(encounterBefore.xpStart).map(([st, xp]) => [st, levelForXp(xp ?? 0)])) : undefined,
        log: [...encounterBefore.log],
      };
    }
    // Mineral specimens turn up while drilling; say so on screen, not just in the journal.
    for (const e of this.state.journal.slice(journalBefore)) if (e.text.startsWith("Mineral specimen:")) this.notify(e.text, "info");
    // A new clue for the Covenant's dossier gets its card (AW-335): the find, their reading, the pay, what's next.
    const newClue = (this.state.clues ?? []).slice(cluesBefore).at(-1);
    const card = newClue ? clueCard(this.state, this.world, newClue.id) : null;
    if (card) this.storyCard = { path: "covenant", ...card };
    const passed = this.state.time - before;
    const lapseBefore = this.timelapse;
    if (options.timelapse !== false && passed >= TIMELAPSE_MIN_MINUTES) this.playTimelapse(before, this.state.time);
    const lapse = this.timelapse !== lapseBefore ? this.timelapse : null;
    // A raider's hail fails the fold, but it isn't an error: the encounter window says it all.
    if (!result.ok && !(encounterAfter && !encounterBefore)) this.notify(result.reason, "error");
    // The sound of what just happened (AW-31, AW-281): a fold, a landing, the rover bay, a call-out. A hail sounds even though the fold failed.
    if (result.ok || (encounterAfter && !encounterBefore)) {
      const entries = this.state.journal.slice(journalBefore);
      const soundAfter = soundSnapshot(this.state, this.world);
      // A raider fight's turn has its own sounds; the rest of the action's follow.
      const combatLines = encounterAfter && encounterAfter === encounterBefore ? encounterAfter.log.slice(combatLogBefore) : [];
      const combat = combatSoundsFor(soundBefore, soundAfter, combatLines);
      const ids = combat.length > 0 ? combat : soundsFor(soundBefore, soundAfter, entries.map((e) => e.kind), entries.map((e) => e.text));
      for (const { id, delay } of soundSchedule(ids)) {
        // A long drilling job hammers away for as long as its time-lapse clock runs.
        if (id === "drill" && lapse) audio.loopFor("drill", lapse.durMs);
        else audio.play(id, delay);
      }
    }
    const valid = validViews(this.state);
    if (!valid.includes(this.view)) this.view = defaultView(this.state);
    this.save();
    this.emit();
    return result;
  }

  /** Run an action and say what the officers learned from it (AW-345): "+6 science XP", or "" when nothing. */
  actLearning<T>(fn: (state: GameState, world: World) => Result<T>, options: ActOptions = {}): { result: Result<T>; xp: string } {
    const before = xpByStation(this.state);
    const result = this.act(fn, options);
    return { result, xp: xpLine(xpGained(before, xpByStation(this.state))) };
  }

  /** Make the call at the current probe decision point. After the last one, the descent plays out and a debrief follows. */
  chooseProbe(option: 0 | 1): void {
    const dive = this.state.probeDive;
    if (!dive || this.timelapse) return;
    const bodyName = this.world.body(dive.bodyId).body.name;
    const res = this.act((s, w) => chooseProbeOption(s, w, option));
    if (!res.ok || !res.value.done || !res.value.result) return;
    const band = depthBand(dive.depth);
    const report: ProbeReport = {
      stage: "signal",
      bodyName,
      depth: dive.depth,
      bandName: band.name,
      km: band.km,
      choices: [...dive.choices],
      result: res.value.result,
    };
    this.probeReport = report;
    this.emit();
    // Let the signal-lost beat land, and the time-lapse clock (if the dive was long enough for one) finish, before the result.
    setTimeout(
      () =>
        this.whenIdle(() => {
          if (this.probeReport === report) {
            report.stage = "debrief";
            this.emit();
          }
        }),
      2200,
    );
  }

  closeProbeReport(): void {
    this.probeReport = null;
    this.emit();
  }

  closeEncounterDebrief(): void {
    this.encounterDebrief = null;
    this.pendingFold = null;
    this.emit();
  }

  /** Leave the encounter to the officers ("fight" or "run"), or take command back with null. */
  setAutoCombat(mode: AutoMode | null): void {
    if (this.autoCombat === mode) return;
    this.autoCombat = mode;
    this.emit();
  }

  /** Pick a burn back up after a contact: the system screen runs it with the usual animation. */
  requestResume(target: FlightTarget): void {
    if (this.state.location.kind !== "space") return;
    this.resumeRequest = target;
    this.view = "system";
    this.emit();
  }

  /** Show the clock sweeping from `from` to `to`: longer stretches play a little longer (1–3.5 s). */
  playTimelapse(from: number, to: number): void {
    const hours = (to - from) / 60;
    const durMs = Math.min(3500, Math.max(1200, 900 + Math.log2(hours) * 420));
    const lapse: TimeLapse = { from, to, startMs: performance.now(), durMs };
    this.timelapse = lapse;
    setTimeout(() => {
      if (this.timelapse === lapse) {
        this.timelapse = null;
        this.emit();
        const queued = this.idleQueue.splice(0);
        for (const fn of queued) fn();
      }
    }, durMs + 700);
  }

  private idleQueue: (() => void)[] = [];

  /** Run `fn` once the time-lapse clock (if any) has finished, so nothing jumps ahead of it. */
  whenIdle(fn: () => void): void {
    if (this.timelapse) this.idleQueue.push(fn);
    else fn();
  }

  go(view: View): void {
    if (!validViews(this.state).includes(view)) return;
    this.view = view;
    this.emit();
  }

  /** Take the captain to the hiring hall: the Hub's Crew tab, scrolled to the recruits. Only while docked. */
  showHiringHall(): void {
    if (this.state.location.kind !== "intrepid") return;
    this.hallRequested = true;
    this.view = "hub";
    this.emit();
  }

  /** Ask before something that can't be taken back (AW-323). */
  confirm(request: ConfirmRequest): void {
    this.pendingConfirm = request;
    this.emit();
  }

  resolveConfirm(yes: boolean, text = ""): void {
    const ask = this.pendingConfirm;
    this.pendingConfirm = null;
    this.emit();
    if (yes && ask) ask.onConfirm(text);
  }

  closeStoryCard(): void {
    this.storyCard = null;
    this.emit();
  }

  openPerkTree(station: Station | null): void {
    this.perkTree = station;
    this.emit();
  }

  setBusy(busy: boolean): void {
    this.animating = busy;
    this.emit();
  }

  notify(text: string, kind: Notice["kind"] = "info"): void {
    noticeSound(kind);
    const id = ++this.noticeId;
    this.notices = [...this.notices.slice(-3), { id, text, kind }];
    this.emit();
    setTimeout(() => {
      this.notices = this.notices.filter((n) => n.id !== id);
      this.emit();
    }, Math.min(12_000, (kind === "error" ? 6000 : kind === "covenant" ? 5000 : 3500) + text.length * 40)); // long reports stay up longer
  }

  /** Autosave. A failure is shown once, and stays marked in the top bar until a save goes through (AW-351). */
  save(): boolean {
    try {
      localStorage.setItem(SAVE_KEY, serialize(this.state));
    } catch (e) {
      const first = this.saveError === null;
      this.saveError = errorText(e);
      if (first) this.notify(`Autosave failed: ${this.saveError} Progress since the last save will be lost if you leave.`, "error");
      return false;
    }
    if (this.saveError !== null) {
      this.saveError = null;
      this.notify("Autosave is working again.", "info");
    }
    this.lastSaved = { wall: Date.now(), time: this.state.time };
    return true;
  }

  /** A screen starts showing something the Archive explains. Pair with dropTopic (see useArchiveTopic). */
  raiseTopic(trigger: ArchiveTrigger): void {
    this.topics.set(trigger, (this.topics.get(trigger) ?? 0) + 1);
    this.emit();
  }

  dropTopic(trigger: ArchiveTrigger): void {
    const n = (this.topics.get(trigger) ?? 0) - 1;
    if (n > 0) this.topics.set(trigger, n);
    else this.topics.delete(trigger);
    this.emit();
  }

  /** The screen triggers that hold right now. */
  screenTopics(): ArchiveTrigger[] {
    return [...this.topics.keys()];
  }

  /** Force subscribers to redraw (e.g. after an animation frame changes UI-only state). */
  emit(): void {
    for (const l of this.listeners) l();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export function validViews(state: GameState): View[] {
  switch (state.location.kind) {
    case "intrepid":
      return ["hub", "starmap"];
    case "space":
      return ["system", "starmap"];
    case "surface":
      // A clan outpost's own screen (AW-256), while the ship stands in its region.
      if (alienOutpostHere(state, worldFor(state.seed, state.worldGen ?? 1))) return ["surface", "alien"];
      return currentOutpost(state) ? ["surface", "outpost"] : ["surface"];
    case "deep":
      // Between the stars there is only the chart (AW-165).
      return ["starmap"];
  }
}

/** Where the captain lands after a fold: the hub if docked, the chart between the stars, else the system. */
export function arrivalView(state: GameState): View {
  const kind = state.location.kind;
  return kind === "intrepid" ? "hub" : kind === "deep" ? "starmap" : "system";
}

export function defaultView(state: GameState): View {
  return validViews(state)[0] as View;
}

/** Re-render the calling component whenever the session changes. */
export function useSession(session: GameSession): GameSession {
  const [, bump] = useReducer((n: number, _: void) => n + 1, 0);
  useEffect(() => session.subscribe(() => bump()), [session]);
  return session;
}

/** A thrown value as a sentence: browser storage throws DOMExceptions ("QuotaExceededError"), saves throw Errors. */
function errorText(e: unknown): string {
  if (e instanceof Error) {
    if (e.name === "QuotaExceededError") return "browser storage is full.";
    return /[.!?]$/.test(e.message) ? e.message : `${e.message}.`;
  }
  return "unknown error.";
}
