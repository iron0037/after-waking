/**
 * The pirate's side of the interface (AW-297): hunting merchants in a system's lanes, hailing the Intrepid from
 * outside as an outlaw, and the outlaw's ways out when stranded. Rules live in src/sim/piracy.ts.
 */
import {
  callDenTow,
  denTowTerms,
  dockFromStandOff,
  helmArrestTerms,
  HUNT_MAX_DAYS,
  huntBlockers,
  huntMerchants,
  isOutlaw,
  lanesQuietUntil,
  weekOdds,
  offIntrepid,
  pardonFine,
  payLoan,
  payPardon,
  rescueQuote,
  turnYourselfIn,
} from "../sim";
import { cr } from "./format";
import type { GameSession } from "./session";
import "./piracy.css";

/**
 * The hunt, confirmed (AW-297). Taking ships is a path with no easy way back, so the first hunts come with a plain
 * warning of what it costs; once a captain has attacked a ship, the rail's button goes straight to the lanes.
 */
/**
 * Watch the lanes, and report a week that turned up nothing (AW-303), as a lost probe's report does. A merchant
 * that turns up opens its own encounter.
 */
export function runHunt(session: GameSession, onEmpty: (text: string) => void): void {
  const r = session.act((s, w) => huntMerchants(s, w));
  if (r.ok && !r.value.found) onEmpty(r.value.text);
}

/** The week's watch came up empty. */
export function HuntReport({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div class="overlay" onClick={onClose}>
      <div class="contracts hunt-window" onClick={(e) => e.stopPropagation()}>
        <div class="journal-head">
          <h2>The lanes stayed empty</h2>
        </div>
        <div class="con-body">
          <p class="small">{text}</p>
          <p class="muted small">Another week here, or another system's lanes: the charted stars are the busiest.</p>
          <div class="btn-row">
            <button class="btn primary" onClick={onClose}>
              OK
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function HuntDialog({ session, onClose, onEmpty }: { session: GameSession; onClose: () => void; onEmpty: (text: string) => void }) {
  const { state, world } = session;
  const loc = state.location;
  if (loc.kind !== "space") return null;
  const odds = weekOdds(world, loc.systemId);
  const quietUntil = lanesQuietUntil(state, loc.systemId);
  const why = huntBlockers(state, world)[0];
  const go = () => {
    onClose();
    runHunt(session, onEmpty);
  };
  return (
    <div class="overlay" onClick={onClose}>
      <div class="contracts hunt-window" onClick={(e) => e.stopPropagation()}>
        <div class="journal-head">
          <h2>Hunt for a merchant</h2>
          <button class="btn" onClick={onClose}>
            Not now
          </button>
        </div>
        <div class="con-body">
          <p class="small">
            Lie in wait in the lanes for up to <strong>{HUNT_MAX_DAYS} days</strong>. Ships are few and the system is vast: about a{" "}
            <strong>{Math.round(odds * 100)}%</strong> chance a merchant worth taking comes within reach this week. If one does, you can still let it
            pass.
          </p>
          <div class="panel hunt-warning">
            <h3 class="danger">This is piracy</h3>
            <ul class="small">
              <li>If they get away, or a distress call gets out, Helm, the Exchange and the ship's clan will all hear of it.</li>
              <li>Enough of that makes you an outlaw: the Intrepid won't let you dock, the Exchange stops taking payments and sends enforcers after its money, and Helm won't tow or rescue you.</li>
              <li>The way back is a heavy fine, paid to Helm from outside the Intrepid.</li>
            </ul>
            <p class="muted small">The Freebooters will think better of you. Few others will.</p>
          </div>
          {quietUntil > 0 && <p class="muted small">Merchants have kept clear of this system since your last attack here.</p>}
          {why && <p class="danger small">{why}</p>}
          <div class="btn-row">
            <button class="btn primary" disabled={!!why} onClick={go}>
              Lie in wait (up to {HUNT_MAX_DAYS} days)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Has this captain already taken up piracy? Then the hunt needs no warning. */
export function huntWarned(session: GameSession): boolean {
  return (session.state.piracy?.reported ?? 0) + (session.state.piracy?.quiet ?? 0) > 0;
}

/** Holding station off the Intrepid as an outlaw: hail the Exchange to pay the note, or Helm to pay the fine. */
export function StandOffPanel({ session, busy = false }: { session: GameSession; busy?: boolean }) {
  const { state } = session;
  if (!offIntrepid(state)) return null;
  const outlaw = isOutlaw(state);
  const fine = pardonFine(state);
  const owed = state.loan.balance;
  const payable = Math.min(owed, state.credits);
  return (
    <section class="panel standoff-panel">
      <h3 class={outlaw ? "danger" : "good"}>{outlaw ? "Holding off the Intrepid" : "Cleared to dock"}</h3>
      {outlaw ? (
        <p class="small">The docking master won't clear an outlaw. You can still hail the Exchange about your note, or Helm about your name.</p>
      ) : (
        <p class="small">Helm has cleared your name. The docking master is waiting for you.</p>
      )}
      {owed > 0 && (
        <div class="standoff-row">
          <span class="small">
            Exchange note: <strong>{cr(owed)}</strong>
          </span>
          <div class="btn-row">
            {[1_000, 10_000].map((n) => (
              <button key={n} class="btn" disabled={busy || state.credits < 1} onClick={() => session.act((s) => payLoan(s, n))}>
                Pay {cr(Math.min(n, payable))}
              </button>
            ))}
            <button class="btn" disabled={busy || payable < 1} onClick={() => session.act((s) => payLoan(s, payable))}>
              Pay {cr(payable)}
            </button>
          </div>
        </div>
      )}
      {outlaw ? (
        <div class="standoff-row">
          <span class="small">
            Helm's fine: <strong>{cr(fine)}</strong> ({state.piracy?.reported ?? 0} reported attack{(state.piracy?.reported ?? 0) === 1 ? "" : "s"})
          </span>
          <button class="btn primary" disabled={busy || state.credits < fine} title={state.credits < fine ? "Not enough credits" : undefined} onClick={() => session.act((s) => payPardon(s))}>
            Pay the fine and clear your name
          </button>
        </div>
      ) : (
        <button class="btn primary" disabled={busy} onClick={() => session.act((s, w) => dockFromStandOff(s, w))}>
          Dock
        </button>
      )}
    </section>
  );
}

/** An outlaw stranded without fuel: the Freebooters' tug to a den, or Helm's cutter home in irons. */
export function OutlawRescue({ session, busy = false }: { session: GameSession; busy?: boolean }) {
  const { state, world } = session;
  if (!isOutlaw(state) || state.location.kind === "intrepid" || !rescueQuote(state, world)) return null;
  const tow = denTowTerms(state, world);
  const { fine } = helmArrestTerms(state);
  return (
    <section class="panel rescue-panel">
      <h3 class="danger">Stranded, and an outlaw</h3>
      <p class="small">Not enough fuel to reach anywhere that will sell you more, and the Exchange won't send a tender for an outlaw.</p>
      {tow ? (
        <button class="btn primary" disabled={busy} onClick={() => session.act((s, w) => callDenTow(s, w))}>
          Call the Freebooters: a tug to {tow.den.name}, {cr(tow.cr)}
        </button>
      ) : (
        <p class="muted small">No pirate's den you know of will send a tug.</p>
      )}
      <button class="btn" disabled={busy} onClick={() => session.act((s, w) => turnYourselfIn(s, w))}>
        Turn yourself in to Helm
      </button>
      <p class="muted small">A Helm cutter hauls you home in irons. The {cr(fine)} fine goes on your note, and your name is cleared.</p>
    </section>
  );
}
