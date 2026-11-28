/** Shown when the tanks can't get the ship home: the way out is a (costly) distress call. */
import { callForRescue, havenLabel, isOutlaw, nearestHaven, rescueQuote } from "../sim";
import { cr } from "./format";
import type { GameSession } from "./session";

export function RescuePanel({ session, busy = false }: { session: GameSession; busy?: boolean }) {
  const { state, world } = session;
  const quote = rescueQuote(state, world);
  // An outlaw gets the Freebooters' tug or Helm's cutter instead (Piracy.tsx, AW-297).
  if (!quote || isOutlaw(state)) return null;
  const haven = nearestHaven(state, world);
  return (
    <section class="panel rescue-panel">
      <h3 class="danger">Not enough fuel to reach a refuel</h3>
      <p class="small">
        The nearest place to refuel is {havenLabel(haven)}, about {haven.fuel.toFixed(1)} units of plicite away; the tanks hold{" "}
        {state.ship.fuel.toFixed(1)}.
      </p>
      <button class="btn primary" disabled={busy} onClick={() => session.act((s, w) => callForRescue(s, w))}>
        Send a distress call
      </button>
      <p class="muted small">
        An Exchange tender brings {quote.fuel} units in about {quote.days} days. {cr(quote.cost)} goes on your note. Expensive, but
        nobody gets left out here.
      </p>
    </section>
  );
}
