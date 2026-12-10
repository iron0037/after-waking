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
  alienPatience,
  answerPhrase,
  nextPhrase,
  nextTopic,
  openTopics,
  patienceBackIn,
  PATIENCE_MAX,
  phraseView,
  shareCharts,
  speciesOf,
  TALK_HOURS,
  topicDone,
  waitWithAliens,
  newHomeHint,
  relicsAboard,
  relicsAsked,
  relicSite,
  RELIC_STORY,
  returnRelics,
} from "../../sim";
import { cr } from "../format";
import { useSession, type GameSession } from "../session";
import "./hub.css";

type AlienTab = "contact" | "relics" | "trade" | "depart";
const LABEL: Record<AlienTab, string> = { contact: "Contact", relics: "Relics", trade: "Trade", depart: "Depart" };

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
  // The Relics tab (AW-312), once they've asked about their lost places.
  const TABS: AlienTab[] = state.aliens?.home?.colonyAsk !== undefined ? ["contact", "relics", "trade", "depart"] : ["contact", "trade", "depart"];

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.key === "Escape") session.go("surface");
      const next = TABS[Number(ev.key) - 1];
      if (next) setTab(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [TABS.length]);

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
        {tab === "relics" && <Relics session={session} />}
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
  const sp = speciesOf(world);
  const a = state.aliens;
  const u = a?.understanding ?? 0;
  const topics = openTopics(state, world);
  const next = nextTopic(state, world);
  // Past the words, a topic can wait on relics brought home (AW-312).
  const needsRelics = !!next && u >= next.at && (a?.home?.returned.length ?? 0) < (next.relics ?? 0);
  const patience = alienPatience(state);
  const [picked, setPicked] = useState<string | null>(null);
  const [said, setSaid] = useState<{ right: boolean; text: string } | null>(null);
  // The topic in conversation: the one picked, if it still has something to say.
  const topic = topics.find((t) => t.id === picked && !topicDone(state, t)) ?? null;
  const phrase = topic ? nextPhrase(state, topic) : null;
  const view = phrase ? phraseView(state, world, phrase) : null;
  const answer = (option: number) => {
    if (!phrase) return;
    const r = session.act((s, w) => answerPhrase(s, w, phrase.id, option));
    if (!r.ok) return;
    const { right, learned, told } = r.value;
    setSaid(
      right
        ? { right, text: `"${phrase.meaning}" They brighten when you get it.${learned > 0 ? ` ${learned} new word${learned === 1 ? "" : "s"}.` : ""}${told ? ` ${told}` : ""}` }
        : { right, text: "They go still, then patiently say it again. Not that." },
    );
  };
  return (
    <div class="hub-grid">
      <section class="panel hub-wide alien-understanding">
        <img
          class="alien-envoy"
          src={`./assets/${sp?.id ?? "remnant"}-envoy.png`}
          alt="Their envoy"
          onError={(e) => ((e.currentTarget as HTMLImageElement).style.display = "none")}
        />
        <div class="hub-section-head">
          <h2>Understanding</h2>
          <span class="muted">
            {(a?.words ?? []).length} of {sp?.words.length ?? 0} words · {Math.round(u)} / 100
          </span>
        </div>
        <div class="bar hub-fuelbar">
          <span style={{ width: `${Math.min(100, u)}%` }} />
        </div>
        <p class="muted small">
          They speak in light. Each conversation, they show you a phrase and wait to see if you follow it: pick what it means. A right reading teaches
          its words, and words you know show translated from then on. A good comms officer rules wrong readings out. Each attempt takes {TALK_HOURS}{" "}
          hours, and their patience runs out after a few.
          {next ? (needsRelics ? " They won't say more until you bring back something of theirs." : ` At ${next.at}, you'll have the words for something new.`) : ""}
        </p>
        <div class="alien-patience small">
          Patience{" "}
          {Array.from({ length: PATIENCE_MAX }, (_, k) => (
            <span key={k} class={`alien-pip ${k < patience ? "on" : ""}`} />
          ))}{" "}
          {patience > 0 ? (
            <span class="muted">
              {patience} more attempt{patience === 1 ? "" : "s"} before they need a rest
            </span>
          ) : (
            <>
              <span class="muted">They've withdrawn for now; one more attempt in about {patienceBackIn(state)} hours.</span>{" "}
              <button class="btn" onClick={() => session.act((s, w) => waitWithAliens(s, w))}>
                Wait with them a day
              </button>
            </>
          )}
        </div>
      </section>
      {topic && view && (
        <section class="panel hub-wide alien-phrase">
          <div class="hub-section-head">
            <h2>{topic.title}</h2>
            <span class="muted">
              {topic.phrases.filter((ph) => (a?.solved ?? []).includes(ph.id)).length} of {topic.phrases.length} understood
            </span>
          </div>
          <p class="alien-context">{view.phrase.context}</p>
          <div class="alien-glyphs">
            {view.words.map((w, k) => (
              <span key={k} class="alien-word">
                <span class="alien-glyph" style={{ color: w.color, textShadow: `0 0 10px ${w.color}` }}>
                  {w.glyph}
                </span>
                <span class={`alien-gloss ${w.gloss ? "" : "muted"}`}>{w.gloss ?? "?"}</span>
              </span>
            ))}
          </div>
          <div class="alien-options">
            {view.options.map((o, k) => (
              <button
                key={k}
                class={`btn alien-option ${o.status !== "open" ? "ruled-out" : ""}`}
                disabled={o.status !== "open" || patience <= 0}
                title={o.status === "struck" ? `${view.strikeBy ?? "Your comms officer"} shakes their head: not that.` : o.status === "tried" ? "You tried that. Not that." : `${TALK_HOURS} hours`}
                onClick={() => answer(k)}
              >
                {o.text}
                {o.status === "struck" && <span class="muted small"> ({view.strikeBy ?? "comms"}: not that)</span>}
              </button>
            ))}
          </div>
          {said && <p class={`small ${said.right ? "good" : "muted"}`}>{said.text}</p>}
        </section>
      )}
      {!topic && said && (
        <section class="panel hub-wide">
          <p class={`small ${said.right ? "good" : "muted"}`}>{said.text}</p>
        </section>
      )}
      {topics.map((t) => {
        const done = topicDone(state, t);
        const solved = t.phrases.filter((ph) => (a?.solved ?? []).includes(ph.id)).length;
        return (
          <section key={t.id} class={`panel hub-card ${done ? "installed" : ""} ${topic?.id === t.id ? "alien-topic-active" : ""}`}>
            <div class="hub-card-head">
              <strong>{t.title}</strong>
              {done ? <span class="tag good">told</span> : <span class="tag accent-tag">{solved} / {t.phrases.length}</span>}
            </div>
            {done ? <p class="small">{t.text}</p> : <p class="muted small">Something you have the words to start on.</p>}
            {!done && topic?.id !== t.id && (
              <button
                class="btn"
                onClick={() => {
                  setPicked(t.id);
                  setSaid(null);
                }}
              >
                Talk about it
              </button>
            )}
          </section>
        );
      })}
      {next && (
        <section class="panel hub-card">
          <div class="hub-card-head">
            <strong class="muted">???</strong>
            <span class="tag">{needsRelics ? `${next.relics} relic${next.relics === 1 ? "" : "s"}` : `at ${next.at}`}</span>
          </div>
          <p class="muted small">{needsRelics ? "There's more they want to say, once you've shown you care: bring back their relics." : "There's more they want to say. Learn more of their words."}</p>
        </section>
      )}
    </div>
  );
}

/** Their lost places (AW-312): what they've asked for, what's aboard, and what each relic told them. */
function Relics({ session }: { session: GameSession }) {
  const { state, world } = session;
  const h = state.aliens?.home;
  const aboard = relicsAboard(state);
  const hint = newHomeHint(state, world);
  if (!h) return null;
  const sysName = (id: string) => world.galaxy.systems.find((x) => x.id === id)?.name ?? id;
  return (
    <div class="hub-grid">
      <section class="panel hub-wide">
        <div class="hub-section-head">
          <h2>Their lost places</h2>
          <span class="muted">{h.returned.length} of 4 brought home</span>
        </div>
        {hint && <p class="small accent">Next: {hint.text}</p>}
        {aboard.length > 0 && (
          <button class="btn primary" onClick={() => session.act((s, w) => returnRelics(s, w))}>
            Return {aboard.length === 1 ? "the relic" : `${aboard.length} relics`} to them
          </button>
        )}
      </section>
      {relicsAsked(state).map((id) => {
        const site = relicSite(world, id);
        const back = h.returned.includes(id);
        const status = back ? "home" : h.found.includes(id) ? "aboard" : h.seen.includes(id) ? "found from orbit" : "lost";
        return (
          <section key={id} class={`panel hub-card ${back ? "installed" : ""}`}>
            <div class="hub-card-head">
              <strong>{back ? RELIC_STORY[id].title : id === "homeworld" ? "Their first world" : "A lost colony"}</strong>
              <span class={`tag ${back ? "good" : "accent-tag"}`}>{status}</span>
            </div>
            <p class="small">{back ? RELIC_STORY[id].text : site ? `Somewhere at ${sysName(site.systemId)}.` : ""}</p>
          </section>
        );
      })}
      {h.gardenNamed !== undefined && (
        <section class="panel hub-wide">
          <h2>The world on their map</h2>
          <p class="small">
            {h.gardenSurveyed !== undefined
              ? "Surveyed, and everything they promised. Put A New Home to the council aboard the Intrepid."
              : "They've shown you where it lies. Survey it in detail from orbit."}
          </p>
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
