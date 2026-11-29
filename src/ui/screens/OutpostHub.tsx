/**
 * A clan outpost's own screen (AW-256, docs/ui_design.md rule 10): settlements are full screen, like the
 * Intrepid. One tab per service the outpost offers; leaving goes back to the surface, where the ship
 * still stands on its pad.
 */
import { useEffect, useState } from "preact/hooks";
import { CLAN_NAMES } from "../../data/ship";
import { currentOutpost, OUTPOST_TYPES, outpostTitle, type Outpost } from "../../sim";
import { useSession, type GameSession } from "../session";
import { DenHall, DenRepairs, OutpostDepart, OutpostFuel, OutpostJobs, OutpostShop, OutpostTrade } from "./surface/OutpostPanel";
import { ShipsPanel } from "./Ships";
import "./hub.css";

type OutpostTab = "jobs" | "fuel" | "shipyard" | "trade" | "crew" | "depart";

const TAB_LABEL: Record<OutpostTab, string> = {
  jobs: "Jobs",
  fuel: "Fuel",
  shipyard: "Shipyard",
  trade: "Trading post",
  crew: "Hiring hall",
  depart: "Depart",
};

/** A den calls its trading post the fence (AW-297). */
function tabLabel(o: Outpost, t: OutpostTab): string {
  return t === "trade" && o.clan === "freebooters" ? "The fence" : TAB_LABEL[t];
}

/**
 * The tabs this outpost has, in the Intrepid's order (market, shipyard, crew, then jobs last: a contract's clock
 * starts when it's accepted). Everyone has fuel, a shipyard (fittings; at a den, ships too) and jobs; the Exchange's
 * trading post and a den's fence buy cargo; a den has a hiring hall.
 */
function tabsFor(o: Outpost): OutpostTab[] {
  const den = o.clan === "freebooters";
  return [...(o.clan === "exchange" || den ? (["trade"] as const) : []), "fuel", "shipyard", ...(den ? (["crew"] as const) : []), "jobs", "depart"];
}

export function OutpostHub({ session }: { session: GameSession }) {
  useSession(session);
  const { state, world } = session;
  const o = currentOutpost(state, world);
  const tabs = o ? tabsFor(o) : [];
  // Open on the first tab, as the Intrepid opens on its Market.
  const [tab, setTab] = useState<OutpostTab>(tabs[0] ?? "jobs");

  // Number keys pick tabs, as on the Intrepid; Escape goes back out.
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.key === "Escape") session.go("surface");
      const next = tabs[Number(ev.key) - 1];
      if (next) setTab(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tabs.join()]);

  if (!o) return null;
  const all = state.contracts ?? [];
  const jobsHere = all.filter((c) => (c.status === "offered" && c.postedAt === o.id) || (c.status === "active" && c.turnInAt === o.id)).length;
  return (
    <div class="full hub outpost-hub">
      <header class="hub-head">
        <div class="hub-id">
          <img class="hub-ship outpost-hub-art" src={`./assets/outpost-${o.clan}.png`} alt={o.name} />
          <div>
            <div class="hub-title-row">
              <h1 class="hub-title">{o.name}</h1>
              <button class="btn primary hub-depart" onClick={() => session.go("surface")} title="Back to the surface (Esc): the ship is on its pad">
                Depart ▸ Surface
              </button>
            </div>
            <div class="muted">
              {outpostTitle(o)}, {o.population} people. {OUTPOST_TYPES[o.clan].blurb}
            </div>
            <div class="muted small">
              {CLAN_NAMES[o.clan]} · your ship: <span class="accent">{state.ship.name}</span>
            </div>
          </div>
        </div>
        <nav class="hub-tabs" role="tablist">
          {tabs.map((t, i) => (
            <button key={t} role="tab" aria-selected={tab === t} class={`hub-tab ${tab === t ? "active" : ""}`} onClick={() => setTab(t)} title={`${tabLabel(o, t)} (${i + 1})`}>
              <span class="hub-tab-key">{i + 1}</span> {tabLabel(o, t)}
              {t === "jobs" && jobsHere > 0 && <span class="hub-badge">{jobsHere}</span>}
            </button>
          ))}
        </nav>
      </header>
      <div class="hub-body">
        {/* The small counters sit in a panel; the jobs, the shipyard and departure are laid out as on the Intrepid (AW-301). */}
        {(tab === "fuel" || tab === "trade" || tab === "crew") && (
          <section class="panel outpost-hub-pane">
            <h2>{tabLabel(o, tab)}</h2>
            {tab === "fuel" && <OutpostFuel session={session} />}
            {tab === "trade" && <OutpostTrade session={session} outpost={o} />}
            {tab === "crew" && <DenHall session={session} outpost={o} />}
          </section>
        )}
        {tab === "jobs" && <OutpostJobs session={session} outpostId={o.id} />}
        {tab === "shipyard" && (
          <div class="hub-grid">
            {o.clan === "freebooters" && <DenRepairs session={session} />}
            <OutpostShop session={session} outpost={o} />
            {/* A den keeps ships (AW-297): the Corsair for sale, and any of yours berthed here, as on the Intrepid. */}
            {o.clan === "freebooters" && <ShipsPanel session={session} />}
          </div>
        )}
        {tab === "depart" && <OutpostDepart session={session} outpost={o} />}
      </div>
    </div>
  );
}
