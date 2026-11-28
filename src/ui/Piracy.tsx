/**
 * The pirate's side of the interface (AW-297): hunting merchants in a system's lanes, hailing the Intrepid from
 * outside as an outlaw, and the outlaw's ways out when stranded. Rules live in src/sim/piracy.ts.
 */
import {
  callDenTow,
  denTowTerms,
  dockFromStandOff,
  helmArrestTerms,
  helmWatches,
  HUNT_HOURS,
  huntBlockers,
  huntMerchants,
  isOutlaw,
  laneTraffic,
  lanesQuietUntil,
  formatDuration,
  offIntrepid,
  pardonFine,
  payLoan,
  payPardon,
  playerSide,
  rescueQuote,
  turnYourselfIn,
} from "../sim";
import { cr } from "./format";
import type { GameSession } from "./session";

/** Watch a system's lanes for a merchant to take. Shown to captains with guns, in a system with traffic. */
export function HuntPanel({ session, busy = false }: { session: GameSession; busy?: boolean }) {
  const { state, world } = session;
  const loc = state.location;
  if (loc.kind !== "space") return null;
  const me = playerSide(state);
  if (me.laser + me.kinetic <= 0) return null;
  const traffic = laneTraffic(world, loc.systemId);
  if (traffic <= 0) return null;
  const why = huntBlockers(state, world)[0];
  const quietUntil = lanesQuietUntil(state, loc.systemId);
  const watched = helmWatches(world, loc.systemId);
  return (
    <section class="panel hunt-panel">
      <h3>The lanes</h3>
      <p class="small">
        Merchant traffic: a <strong>{Math.round(traffic * 100)}%</strong> chance of a ship worth taking in one {HUNT_HOURS}-hour watch.
        {watched ? <span class="danger"> Helm patrols this system: anything you do here will be reported.</span> : null}
      </p>
      {quietUntil > 0 && <p class="muted small">Merchants are steering clear after your last attack here, for about {formatDuration(quietUntil - state.time)}.</p>}
      <button class="btn" disabled={busy || !!why} title={why ?? "Lie in wait for a merchant ship"} onClick={() => session.act((s, w) => huntMerchants(s, w))}>
        Hunt for a merchant
      </button>
      {isOutlaw(state) ? <p class="danger small">You're an outlaw: the Intrepid won't let you dock, and the Exchange's enforcers are looking for you.</p> : null}
    </section>
  );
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
