/**
 * The alien outpost's own screen (AW-279): talking (understanding, topics), trade (their plicite, your charts), and
 * the way back to the ship. Laid out like a clan outpost (OutpostHub), with its own tabs.
 */
import { useEffect, useState } from "preact/hooks";
import {
  alienFuelPrice,
  alienOutpostHere,
  buyAlienFuel,
  CHARTS_AT,
  CHARTS_HOURS,
  chartsToShare,
  effectiveStats,
  nextTopic,
  openTopics,
  shareCharts,
  speciesOf,
  talkGain,
  talkWithAliens,
  TALK_HOURS,
} from "../../sim";
import { cr } from "../format";
import { useSession, type GameSession } from "../session";
import "./hub.css";

type AlienTab = "contact" | "trade" | "depart";
const TABS: AlienTab[] = ["contact", "trade", "depart"];
const LABEL: Record<AlienTab, string> = { contact: "Contact", trade: "Trade", depart: "Depart" };

/** What they think of you, in words. */
function repWords(rep: number): string {
  if (rep >= 50) return "warm";
  if (rep >= 20) return "friendly";
  if (rep > -10) return "curious";
  if (rep > -40) return "wary";
  return "cold";
}

export function AlienHub({ session }: { session: GameSession }) {
  useSession(session);
  const { state, world } = session;
  const place = alienOutpostHere(state, world);
  const sp = speciesOf(world);
  const [tab, setTab] = useState<AlienTab>("contact");

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.key === "Escape") session.go("surface");
      const next = TABS[Number(ev.key) - 1];
      if (next) setTab(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!place || !sp) return null;
  const a = state.aliens;
  const u = a?.understanding ?? 0;
  const knowsNames = (a?.topics ?? []).includes("names");
  return (
    <div class="full hub outpost-hub alien-hub">
      <header class="hub-head">
        <div class="hub-id">
          <img class="hub-ship outpost-hub-art" src={`./assets/outpost-${sp.id}.png`} alt={sp.outpostName} onError={(e) => ((e.currentTarget as HTMLImageElement).style.visibility = "hidden")} />
          <div>
            <div class="hub-title-row">
              <h1 class="hub-title">{sp.outpostName.replace(/^the /, "The ")}</h1>
              <button class="btn primary hub-depart" onClick={() => session.go("surface")} title="Back to the surface (Esc): the ship is on its pad">
                Depart ▸ Surface
              </button>
            </div>
            <div class="muted">
              The outpost of {sp.name}
              {knowsNames ? `, who call themselves ${sp.selfName}` : ""}. {sp.blurb}
            </div>
            <div class="muted small">
              Understanding <span class="accent">{Math.round(u)}</span> / 100 · they seem <span class="accent">{repWords(a?.rep ?? 0)}</span> · recordings aboard: {a?.recordings ?? 0}
            </div>
          </div>
        </div>
        <nav class="hub-tabs" role="tablist">
          {TABS.map((t, i) => (
            <button key={t} role="tab" aria-selected={tab === t} class={`hub-tab ${tab === t ? "active" : ""}`} onClick={() => setTab(t)} title={`${LABEL[t]} (${i + 1})`}>
              <span class="hub-tab-key">{i + 1}</span> {LABEL[t]}
            </button>
          ))}
        </nav>
      </header>
      <div class="hub-body">
        {tab === "contact" && <Contact session={session} />}
        {tab === "trade" && <Trade session={session} />}
        {tab === "depart" && (
          <div class="hub-grid">
            <section class="panel">
              <h2>Depart</h2>
              <p class="muted small">The ship is on its pad beside {sp.outpostName}. Lift off from the surface when you're ready.</p>
              <button class="btn primary big" onClick={() => session.go("surface")}>
                Back to the ship ▸
              </button>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

function Contact({ session }: { session: GameSession }) {
  const { state, world } = session;
  const a = state.aliens;
  const u = a?.understanding ?? 0;
  const topics = openTopics(state, world);
  const next = nextTopic(state, world);
  return (
    <div class="hub-grid">
      <section class="panel hub-wide alien-understanding">
        <img
          class="alien-envoy"
          src={`./assets/${speciesOf(world)?.id ?? "remnant"}-envoy.png`}
          alt="Their envoy"
          onError={(e) => ((e.currentTarget as HTMLImageElement).style.display = "none")}
        />
        <div class="hub-section-head">
          <h2>Understanding</h2>
          <span class="muted">{Math.round(u)} / 100</span>
        </div>
        <div class="bar hub-fuelbar">
          <span style={{ width: `${Math.min(100, u)}%` }} />
        </div>
        <p class="muted small">
          Every conversation takes {TALK_HOURS} hours and teaches the crew a little more of the language: faster with a good comms officer, slower on
          ground you've already covered. Each one is recorded; the Lyceum's linguists aboard the Intrepid will pay for the recordings and send back
          what they learn.
          {next ? ` At ${next.at}, you'll have the words for something new.` : " You can follow nearly everything they say."}
        </p>
      </section>
      {topics.map((t) => {
        const done = (a?.topics ?? []).includes(t.id);
        return (
          <section key={t.id} class={`panel hub-card ${done ? "installed" : ""}`}>
            <div class="hub-card-head">
              <strong>{t.title}</strong>
              {!done && <span class="tag accent-tag">new</span>}
            </div>
            {done ? <p class="small">{t.text}</p> : <p class="muted small">Something you have the words for now.</p>}
            <button class="btn" onClick={() => session.act((s, w) => talkWithAliens(s, w, t.id))} title={`${TALK_HOURS} hours`}>
              {done ? "Talk about it again" : "Talk about it"} <span class="muted">(+{talkGain(state, t.id)})</span>
            </button>
          </section>
        );
      })}
      {next && (
        <section class="panel hub-card">
          <div class="hub-card-head">
            <strong class="muted">???</strong>
            <span class="tag">at {next.at}</span>
          </div>
          <p class="muted small">There's more they want to say. Keep talking.</p>
        </section>
      )}
    </div>
  );
}

function Trade({ session }: { session: GameSession }) {
  const { state, world } = session;
  const stats = effectiveStats(state);
  const price = alienFuelPrice(state);
  const room = Math.floor(stats.fuelCapacity - state.ship.fuel);
  const fill = Math.min(room, Math.floor(state.credits / price));
  const u = state.aliens?.understanding ?? 0;
  const charts = chartsToShare(state).length;
  return (
    <div class="hub-grid">
      <section class="panel">
        <h2>Plicite</h2>
        <p class="small">
          {cr(price)} a unit. Tanks {Math.round(state.ship.fuel)} / {stats.fuelCapacity}.{" "}
          <span class="muted">They haven't much to spare; the better they think of you, the less they ask.</span>
        </p>
        <div class="btn-row">
          <button class="btn" disabled={fill <= 0} onClick={() => session.act((s, w) => buyAlienFuel(s, w, fill))}>
            Fill up{fill > 0 ? ` (${cr(fill * price)})` : ""}
          </button>
          <button class="btn" disabled={Math.min(10, fill) <= 0} onClick={() => session.act((s, w) => buyAlienFuel(s, w, 10))}>
            +10
          </button>
        </div>
      </section>
      <section class="panel">
        <h2>Star charts</h2>
        {u < CHARTS_AT ? (
          <p class="muted small">They don't yet understand what the charts are. Keep talking (understanding {CHARTS_AT}).</p>
        ) : (
          <>
            <p class="small">
              They have no charts of their own, and study every one you give them.{" "}
              {charts > 0 ? `You have ${charts} they haven't seen.` : "They have every chart you've got: visit new stars to bring them more."}
            </p>
            <button class="btn primary" disabled={charts === 0} onClick={() => session.act((s, w) => shareCharts(s, w))} title={`${CHARTS_HOURS} hours`}>
              Share the charts
            </button>
          </>
        )}
      </section>
    </div>
  );
}
