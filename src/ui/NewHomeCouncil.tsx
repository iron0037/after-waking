/**
 * A New Home before the council (AW-312): how the clans would vote today, and the vote itself. A majority carries
 * it and ends the career; voted down, it can come back in a month.
 */
import { CLAN_NAMES } from "../data/ship";
import { councilBlockers, councilMajority, councilVotes, newHomePlaces, putToCouncil } from "../sim";
import type { GameSession } from "./session";

export function NewHomeCouncil({ session }: { session: GameSession }) {
  const { state, world } = session;
  const p = newHomePlaces(world);
  const h = state.aliens?.home;
  if (!p || h?.gardenSurveyed === undefined || state.ending) return null;
  const votes = councilVotes(state);
  const yes = votes.filter((v) => v.yes).length;
  const need = councilMajority();
  const blockers = councilBlockers(state, world);
  const garden = world.body(p.garden.bodyId).body.name;
  return (
    <section class="panel council-panel newhome-council">
      <h3>A New Home</h3>
      <p class="small">
        The Velesh have offered to carry the Intrepid to {garden}. Two million people would have a world of their own. It needs the council: a
        majority of the clans, {need} of {votes.length}.
      </p>
      <ul class="newhome-votes small">
        {votes.map((v) => (
          <li key={v.clan} class={v.yes ? "good" : "muted"}>
            {v.yes ? "✓" : "✗"} {CLAN_NAMES[v.clan]}: {v.why}
          </li>
        ))}
      </ul>
      <p class="small">
        As things stand: <strong class={yes >= need ? "good" : "accent"}>{yes}</strong> for, {votes.length - yes} against.
      </p>
      <button
        class="btn primary"
        disabled={blockers.length > 0}
        title={blockers[0]}
        onClick={() =>
          session.confirm({
            title: "Put A New Home to the council?",
            text:
              yes >= need
                ? "If the vote carries, the Velesh carry the Intrepid to its new world and your career ends with the career report and a place in the hall of fame."
                : `As things stand it would fail (${yes} of ${need} needed), and the council won't hear it again for a month.`,
            confirmLabel: "Call the vote",
            tone: yes >= need ? "danger" : undefined,
            onConfirm: () => session.act((s, w) => putToCouncil(s, w), { timelapse: false }),
          })
        }
      >
        Call the vote
      </button>
      {blockers.length > 0 && <p class="muted small">{blockers[0]}</p>}
    </section>
  );
}
