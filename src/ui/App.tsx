import { ArchivePanel } from "./ArchivePanel";
import { ShipStatus } from "./ShipStatus";
import { useEffect, useState } from "preact/hooks";
import { Compendium } from "./Compendium";
import { preloadSprites } from "./compendiumSprites";
import { Clans } from "./Clans";
import { Contracts } from "./Contracts";
import { CrewOverlay } from "./Crew";
import { EncounterOverlay } from "./Encounter";
import { EndingScreen } from "./Ending";
import { Journal, type JournalSection } from "./Journal";
import { ConfirmDialog, CovenantInvite, StoryCardPopup } from "./Dialogs";
import { ProbeDiveOverlay } from "./ProbeDive";
import { LevelUpPopup, PerkTreeModal } from "./PerkTree";
import { TimeLapseClock } from "./TimeLapseClock";
import { TitleScreen } from "./TitleScreen";
import { TopBar } from "./TopBar";
import { defaultView, GameSession, useSession } from "./session";
import { Hub } from "./screens/Hub";
import { StarMap } from "./screens/StarMap";
import { SurfaceView } from "./screens/SurfaceView";
import { AlienHub } from "./screens/AlienHub";
import { OutpostHub } from "./screens/OutpostHub";
import { SystemView } from "./screens/SystemView";
import { warmTerrain } from "./screens/surface/terrainImage";
import { audio, installAudioGestures } from "./audio/engine";
import { musicFor, musicUrl } from "./audio/music";
import { currentOutpost } from "../sim";

const SIDE_KEY = "after-waking/ui/side-hidden";

export function App() {
  const [session, setSession] = useState<GameSession | null>(null);
  // Audio starts on the first click or key, and buttons click softly (AW-31).
  useEffect(() => installAudioGestures(), []);
  return session ? <Game session={session} onQuit={() => setSession(null)} /> : <TitleScreen onStart={setSession} />;
}

function Game({ session, onQuit }: { session: GameSession; onQuit: () => void }) {
  useSession(session);
  const [journalOpen, setJournalOpen] = useState(false);
  /** The journal page to open on (AW-322: the story card opens Harrow's Reserve). */
  const [journalSection, setJournalSection] = useState<JournalSection>("log");
  const [compendiumOpen, setCompendiumOpen] = useState(false);
  const [contractsOpen, setContractsOpen] = useState(false);
  const [clansOpen, setClansOpen] = useState(false);
  const [shipOpen, setShipOpen] = useState(false);
  const [crewOpen, setCrewOpen] = useState(false);
  // The side panel can be tucked away for a full-width map (AW-255). A view setting, kept in this browser.
  const [sideHidden, setSideHidden] = useState(() => {
    try {
      return localStorage.getItem(SIDE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleSide = () =>
    setSideHidden((h) => {
      try {
        localStorage.setItem(SIDE_KEY, h ? "0" : "1");
      } catch {
        // Not remembered; it still works for this visit.
      }
      return !h;
    });

  // Get the terrain workers going as soon as the game is up (and tell them which world is in orbit), so the first
  // surface doesn't wait for threads, textures or the universe to be built.
  const loc = session.state.location;
  const orbiting = loc.kind === "space" ? loc.orbiting : null;
  useEffect(() => {
    warmTerrain(session.state.seed, session.state.worldGen ?? 1, orbiting);
  }, [session, orbiting]);
  // The compendium's sprite atlas, fetched and decoded now rather than when the book is opened.
  useEffect(() => {
    void preloadSprites();
  }, []);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement || session.busy) return;
      // A raider has the floor: no hotkeys until the encounter (and its debrief) is settled.
      if (session.state.encounter || session.encounterDebrief) return;
      if (session.pendingConfirm || session.storyCard) return;
      if (ev.key === "j" || ev.key === "J") {
        setJournalSection("log");
        setJournalOpen((o) => !o);
      }
      // C is a hex movement key on the surface (down-right), so the compendium lives on B ("book").
      else if (ev.key === "b" || ev.key === "B") setCompendiumOpen((o) => !o);
      else if (ev.key === "k" || ev.key === "K") setContractsOpen((o) => !o);
      else if (ev.key === "l" || ev.key === "L") setClansOpen((o) => !o);
      // H is "home" on the map screens (center on the ship); each screen handles it. The ship window is I ("inventory").
      else if (ev.key === "i" || ev.key === "I") setShipOpen((o) => !o);
      else if (ev.key === "o" || ev.key === "O") setCrewOpen((o) => !o);
      else if (ev.key === "p" || ev.key === "P") toggleSide();
      else if (ev.key === "Escape") {
        if (session.perkTree) session.openPerkTree(null);
        else setCrewOpen(false);
        setJournalOpen(false);
        setCompendiumOpen(false);
        setContractsOpen(false);
        setClansOpen(false);
        setShipOpen(false);
      }
      else if (ev.key === "m" || ev.key === "M") session.go(session.view === "starmap" ? defaultView(session.state) : "starmap");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [session]);

  // Level-ups wait for animations (flights, drives, time-lapses) to finish, and for any tree the player has open.
  const levelUp = session.busy || session.timelapse || session.perkTree || session.probeReport || session.state.encounter || session.encounterDebrief ? null : (session.state.levelUps?.[0] ?? null);
  // With a window open over the game, the Archive floats above it instead of docking above the journal footer.
  const windowOpen =
    journalOpen || compendiumOpen || contractsOpen || clansOpen || shipOpen || crewOpen || !!session.perkTree || !!levelUp || !!session.state.encounter ||
    !!session.encounterDebrief || !!session.probeReport || !!session.state.probeDive;
  const latest = session.state.journal.slice(-2).reverse();

  // The soundtrack follows the screen, and a raider on the scope (AW-274). The ending picks its own.
  const stage = session.state.encounter?.stage ?? null;
  const over = !!session.state.ending;
  const landedOn = loc.kind === "surface" ? session.world.body(loc.bodyId).body : null;
  const atDen = session.view === "outpost" && currentOutpost(session.state, session.world)?.clan === "freebooters";
  const cue = musicFor(session.view, stage, landedOn, atDen);
  useEffect(() => {
    if (!over) audio.music(musicUrl(cue));
  }, [cue, over]);

  // The career is over (AW-199): the ending takes the whole screen.
  if (session.state.ending) return <EndingScreen session={session} onTitle={onQuit} />;

  return (
    <div class="game">
      <TopBar
        session={session}
        onJournal={() => {
          setJournalSection("log");
          setJournalOpen(true);
        }} onCompendium={() => setCompendiumOpen(true)}
        onContracts={() => setContractsOpen(true)} onClans={() => setClansOpen(true)} onCrew={() => setCrewOpen(true)} onShip={() => setShipOpen(true)}
        onQuit={onQuit} />
      <main class={`main ${sideHidden ? "side-hidden" : ""}`}>
        <button
          class="side-toggle"
          onClick={toggleSide}
          aria-label={sideHidden ? "Show the side panel" : "Hide the side panel"}
          title={sideHidden ? "Show the side panel (P)" : "Hide the side panel (P)"}
        >
          {sideHidden ? "◂" : "▸"}
        </button>
        {session.view === "hub" && <Hub session={session} />}
        {session.view === "starmap" && <StarMap session={session} />}
        {session.view === "system" && <SystemView session={session} />}
        {session.view === "surface" && <SurfaceView session={session} />}
        {session.view === "outpost" && <OutpostHub session={session} />}
        {session.view === "alien" && <AlienHub session={session} />}
      </main>
      <ArchivePanel session={session} floating={windowOpen} />
      <footer class="journal-strip" onClick={() => setJournalOpen(true)} title="Open journal (J)">
        {latest.map((e, i) => (
          <div key={i} class={`strip-entry kind-${e.kind}`}>
            {e.text}
          </div>
        ))}
      </footer>
      {journalOpen && <Journal session={session} section={journalSection} onClose={() => setJournalOpen(false)} />}
      {compendiumOpen && <Compendium session={session} onClose={() => setCompendiumOpen(false)} />}
      {contractsOpen && <Contracts session={session} onClose={() => setContractsOpen(false)} />}
      {clansOpen && <Clans session={session} onClose={() => setClansOpen(false)} />}
      {shipOpen && <ShipStatus session={session} onClose={() => setShipOpen(false)} />}
      {crewOpen && <CrewOverlay session={session} onClose={() => setCrewOpen(false)} />}
      <ProbeDiveOverlay session={session} />
      <EncounterOverlay session={session} />
      {session.perkTree && <PerkTreeModal session={session} station={session.perkTree} onClose={() => session.openPerkTree(null)} />}
      {levelUp && <LevelUpPopup session={session} up={levelUp} />}
      {session.timelapse && <TimeLapseClock lapse={session.timelapse} />}
      <StoryCardPopup
        session={session}
        onJournal={() => {
          const path = session.storyCard?.path;
          setJournalSection(path === "remnant" ? "language" : path === "covenant" ? "dossier" : "reserve");
          setJournalOpen(true);
        }}
      />
      <CovenantInvite session={session} />
      <ConfirmDialog session={session} />
      <div class="notices">
        {session.notices.map((n) => (
          <div key={n.id} class={`notice notice-${n.kind}`}>
            {n.text}
          </div>
        ))}
      </div>
    </div>
  );
}
