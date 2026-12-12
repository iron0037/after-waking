import { SoundSettings } from "./SoundSettings";
import { useEffect, useState } from "preact/hooks";
import { audio } from "./audio/engine";
import { musicUrl } from "./audio/music";
import { Intro } from "./Intro";
import { CAPTAIN_CLANS } from "../data/clans";
import { FIRST_NAMES, SURNAMES } from "../data/crew";
import { CLAN_NAMES, type ClanId } from "../data/ship";
import { captainTitle, DEFAULT_PEOPLE, DEFAULT_UNIVERSE, forcedSpecies, scenario, SCENARIOS, type PeopleSettings, type ScenarioId, type UniverseSettings } from "../sim";
import { NewGameSettings } from "./NewGameSettings";
import { EndingCinematic, earnedFilms, FILM_NAMES, HallOfFame, readHall, type EndingFilm } from "./Ending";
import { PortraitPicker } from "./portraits";
import { GameSession } from "./session";

const CLAN_ORDER = Object.keys(CAPTAIN_CLANS) as ClanId[];
const FALLBACK_NAME = "Reyes";
const DEFAULT_SHIP = "Second Chance";

function randomName(): string {
  const first = FIRST_NAMES[Math.floor(Math.random() * FIRST_NAMES.length)] ?? "Ada";
  const last = SURNAMES[Math.floor(Math.random() * SURNAMES.length)] ?? FALLBACK_NAME;
  return `${first} ${last}`;
}

type Page = "menu" | "new" | "options" | "hall" | "intro";

/** The title screen: New Game, Continue Game and Options; new-game settings live on their own page. */
export function TitleScreen({ onStart }: { onStart: (s: GameSession) => void }) {
  const slot = GameSession.slot();
  const saved = slot.kind === "ok" ? slot.session : null;
  const [page, setPage] = useState<Page>("menu");
  const [film, setFilm] = useState<EndingFilm | null>(null);
  // The title theme (AW-274), except while a cinematic plays its own music.
  useEffect(() => audio.music(page === "intro" || film ? null : musicUrl("music-title")), [page, film]);
  if (film) return <EndingCinematic film={film} onDone={() => setFilm(null)} />;
  if (page === "new") return <NewGame saved={slot.kind !== "empty"} onStart={onStart} onBack={() => setPage("menu")} />;
  if (page === "options") return <Options onBack={() => setPage("menu")} onIntro={() => setPage("intro")} onFilm={setFilm} />;
  if (page === "intro") return <Intro onDone={() => setPage("options")} />;
  if (page === "hall") return <HallOfFame onBack={() => setPage("menu")} />;
  const finished = !!saved?.state.ending;
  // A test scenario (?scenario=pirate): a ready-made start for playtesting one part of the game.
  const scenarioId = (typeof location === "undefined" ? null : new URLSearchParams(location.search).get("scenario")) as ScenarioId | null;
  const test = scenarioId && scenarioId in SCENARIOS ? SCENARIOS[scenarioId] : null;
  const startScenario = () => {
    const st = scenarioId ? scenario(scenarioId) : null;
    if (!st) return;
    const s = new GameSession(st);
    s.save();
    onStart(s);
  };
  const hallSize = readHall().length;
  return (
    <div class="title-screen">
      <div class="title-card title-menu">
        <h1>AFTER WAKING</h1>
        <p class="title-sub">AW 30 · Thirty years since the Waking</p>
        <p class="title-blurb">
          Two million people woke among unknown stars. The Intrepid can't move without fuel no one has yet found.
          You've just signed for a third-rate freighter and a debt to the Exchange. Somewhere out in the Verge are
          ore, answers, and maybe a home.
        </p>
        <div class="title-buttons">
          {test && (
            <button class="btn big" onClick={startScenario} title={`${test.blurb} Replaces your saved game.`}>
              Test: {test.title}
              <span class="title-save small">Replaces your saved game</span>
            </button>
          )}
          <button class="btn big" onClick={() => setPage("new")}>
            New Game
          </button>
          {slot.kind === "broken" && (
            <div class="title-broken" role="alert">
              <strong>Your saved game can't be read.</strong>
              <span class="small">{slot.reason}</span>
              {slot.raw && (
                <button class="btn" onClick={() => downloadText("after-waking-save.json", slot.raw)}>
                  Download the save file
                </button>
              )}
              <span class="small muted">Starting a new game will replace it.</span>
            </div>
          )}
          <button
            class={`btn big ${saved ? "primary" : ""}`}
            disabled={!saved}
            onClick={() => saved && onStart(saved)}
            title={saved ? undefined : slot.kind === "broken" ? "The saved game can't be read" : "No saved game yet"}
          >
            {finished ? "View Ending" : "Continue Game"}
            {saved && (
              <span class="title-save small">
                {captainTitle(saved.state.captain.name)}, {saved.state.ship.name}
              </span>
            )}
          </button>
          {hallSize > 0 && (
            <button class="btn big" onClick={() => setPage("hall")}>
              Hall of Fame <span class="title-save small">{hallSize} finished {hallSize === 1 ? "career" : "careers"}</span>
            </button>
          )}
          <button class="btn big" onClick={() => setPage("options")}>
            Options
          </button>
        </div>
      </div>
    </div>
  );
}

function Options({ onBack, onIntro, onFilm }: { onBack: () => void; onIntro: () => void; onFilm: (f: EndingFilm) => void }) {
  // Each ending's cinematic can be watched again here, once it's been reached (AW-293).
  const films = earnedFilms(readHall());
  return (
    <div class="title-screen">
      <div class="title-card title-menu">
        <h2>Options</h2>
        <h3>Sound</h3>
        <SoundSettings />
        <p class="muted">Coming soon: text size, difficulty (fuel strictness, combat speed, clock pressure), and keyboard shortcuts.</p>
        <div class="title-buttons">
          <button class="btn big" onClick={onIntro}>
            Watch the intro
          </button>
          {films.map((f) => (
            <button key={f} class="btn big" onClick={() => onFilm(f)}>
              Watch the ending: {FILM_NAMES[f]}
            </button>
          ))}
          <button class="btn big" onClick={onBack}>
            Back
          </button>
        </div>
      </div>
    </div>
  );
}

function NewGame({ saved, onStart, onBack }: { saved: boolean; onStart: (s: GameSession) => void; onBack: () => void }) {
  const [name, setName] = useState(randomName);
  const [face, setFace] = useState<number | null>(null);
  const [shipName, setShipName] = useState(DEFAULT_SHIP);
  const [clan, setClan] = useState<ClanId | null>(null);
  const [seed, setSeed] = useState(() => String(Math.floor(Math.random() * 1_000_000)));
  const [guidance, setGuidance] = useState(true);
  const [step, setStep] = useState<"character" | "universe">("character");
  const [universe, setUniverse] = useState<UniverseSettings>(DEFAULT_UNIVERSE);
  const [people, setPeople] = useState<PeopleSettings>(DEFAULT_PEOPLE);

  // A new career opens with the intro (AW-234); the session is made first, so skipping goes straight in.
  const [begun, setBegun] = useState<GameSession | null>(null);
  const start = () => {
    const forced = forcedSpecies(typeof location === "undefined" ? "" : location.search);
    // An empty seed field rolls a random galaxy (AW-334); the field only takes digits.
    const n = /^\d+$/.test(seed) ? Number.parseInt(seed, 10) : Math.floor(Math.random() * 1_000_000);
    setBegun(
      GameSession.fresh(
        n,
        name.trim() || FALLBACK_NAME,
        clan ?? undefined,
        shipName.trim() || DEFAULT_SHIP,
        face ?? undefined,
        guidance,
        // ?aliens=stripfleet (or remnant) forces the species for playtesting (AW-315).
        forced ? { ...universe, aliens: true, species: forced } : universe,
        people,
      ),
    );
  };

  if (begun) return <Intro onDone={() => onStart(begun)} />;

  if (step === "universe") {
    return (
      <div class="title-screen">
        <div class="title-card">
          <div class="new-game-head">
            <button class="btn" onClick={() => setStep("character")}>
              ← Captain
            </button>
            <h2>New game: the Verge</h2>
          </div>
          <div class="new-game">
            <NewGameSettings seed={seed} onSeed={setSeed} universe={universe} onUniverse={setUniverse} people={people} onPeople={setPeople} />
            <button class="btn big primary" onClick={start}>
              Begin
            </button>
            {saved && <p class="muted small">Starting a new game overwrites the current save.</p>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div class="title-screen">
      <div class="title-card">
        <div class="new-game-head">
          <button class="btn" onClick={onBack}>
            ← Back
          </button>
          <h2>New game: your captain</h2>
        </div>
        <div class="new-game">
          <div class="new-game-fields">
            <label>
              Your name
              <span class="name-row">
                <input value={name} placeholder="Your name" onInput={(e) => setName((e.target as HTMLInputElement).value)} maxLength={32} />
                <button class="btn reroll" title="Pick another name" onClick={() => setName(randomName())}>
                  ↻
                </button>
              </span>
            </label>
            <label>
              Ship name
              <input value={shipName} placeholder={DEFAULT_SHIP} onInput={(e) => setShipName((e.target as HTMLInputElement).value)} maxLength={32} />
            </label>
          </div>
          <p class="new-game-preview">
            You'll be <strong class="accent">{captainTitle(name.trim() || FALLBACK_NAME)}</strong> of the <strong>{shipName.trim() || DEFAULT_SHIP}</strong>.
          </p>

          <div class="clan-pick-head">
            <strong>Your portrait</strong>
            <span class="muted small">Or leave it to chance.</span>
          </div>
          <PortraitPicker age={28} value={face} onPick={setFace} />

          <div class="clan-pick-head">
            <strong>Your clan</strong>
            <span class="muted small">Every clan gives a perk and charges for it.</span>
          </div>
          <div class="clan-pick" role="radiogroup" aria-label="Starting clan">
            <button type="button" role="radio" aria-checked={clan === null} class={`clan-card ${clan === null ? "selected" : ""}`} onClick={() => setClan(null)}>
              <span class="clan-card-name">No clan (independent)</span>
              <span class="clan-card-line muted">No perk and no cost. You answer to nobody but the Exchange.</span>
            </button>
            {CLAN_ORDER.map((id) => (
              <button
                type="button"
                key={id}
                role="radio"
                aria-checked={clan === id}
                class={`clan-card ${clan === id ? "selected" : ""}`}
                onClick={() => setClan(id)}
              >
                <span class="clan-card-name">{CLAN_NAMES[id]}</span>
                <span class="clan-card-line is-perk">
                  <b>Perk</b> {CAPTAIN_CLANS[id].perk}
                </span>
                <span class="clan-card-line is-cost">
                  <b>Cost</b> {CAPTAIN_CLANS[id].cost}
                </span>
              </button>
            ))}
          </div>

          <label class="new-game-check">
            <input type="checkbox" checked={guidance} onChange={(e) => setGuidance((e.target as HTMLInputElement).checked)} />
            <span>
              Archive guidance (recommended for new captains)
              <span class="muted small"> The Archive annotates each new procedure once. Silence it any time from the Journal.</span>
            </span>
          </label>

          <button class="btn big primary" onClick={() => setStep("universe")}>
            Next: the Verge ▸
          </button>
        </div>
      </div>
    </div>
  );
}

/** Save a copy of a text file to the player's computer (a save the game can't read, AW-351). */
function downloadText(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
