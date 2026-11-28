import { SoundButton } from "./SoundSettings";
import { activeRegion, ageAt, captainTitle, compendiumTotals, criticalPatient, crewAlerts, crewFreePoints, dist, effectiveStats, formatDate, formatDuration, INTREPID_POS, isOutlaw, siteHere, type GameState, type World } from "../sim";
import { STATION_INFO } from "../data/crew";
import { cargoSummary, cr, pct } from "./format";
import type { GameSession } from "./session";

export function TopBar({
  session,
  onJournal,
  onCompendium,
  onContracts,
  onClans,
  onCrew,
  onShip,
  onQuit,
}: {
  session: GameSession;
  onJournal: () => void;
  onCompendium: () => void;
  onContracts: () => void;
  onClans: () => void;
  onCrew: () => void;
  onShip: () => void;
  onQuit: () => void;
}) {
  const { state, world } = session;
  const stats = effectiveStats(state);
  const foldReady = state.time >= state.foldReadyAt;
  const bankedPoints = crewFreePoints(state);
  const alerts = crewAlerts(state);
  const critical = criticalPatient(state);
  const alertLines = [
    ...(critical ? [`${STATION_INFO[critical.member.station].title} ${critical.member.name} is critically injured: ${formatDuration(Math.max(0, critical.minutesLeft))} to reach the Intrepid`] : []),
    ...(state.crew ?? []).filter((m) => m.injury && m.injury.severity < 3).map((m) => `${STATION_INFO[m.station].title} ${m.name} is injured`),
    ...alerts.onNotice.map((m) => `${STATION_INFO[m.station].title} ${m.name} has given notice`),
    ...alerts.emptyPosts.map((st) => `${STATION_INFO[st].title}: post empty`),
  ];
  const activeContracts = (state.contracts ?? []).filter((c) => c.status === "active").length;
  return (
    <header class="topbar">
      <div class="tb-block">
        <div class="tb-label">{formatDate(state.time)}</div>
        <div class="tb-value">
          {captainTitle(state.captain.name)}, {ageAt(state.captain.born, state.time)}
        </div>
      </div>
      <div class="tb-block">
        <div class="tb-label">Location</div>
        <div class="tb-value">{locationLabel(state, world)}</div>
      </div>
      <div class="tb-block">
        <div class="tb-label">Credits</div>
        <div class="tb-value accent">{cr(state.credits)}</div>
      </div>
      <div class="tb-block" title="Plicite fuel">
        <div class="tb-label">
          Fuel {state.ship.fuel.toFixed(1)} / {stats.fuelCapacity}
        </div>
        <div class="bar">
          <span style={{ width: `${pct(state.ship.fuel, stats.fuelCapacity)}%` }} />
        </div>
      </div>
      <button class="tb-block tb-click" onClick={onShip} title="Ship status: hold, specimens, vehicles (I)">
        <div class="tb-label">Hold</div>
        <div class="tb-value">{cargoSummary(state.ship.cargo, stats.cargoCapacityT)}</div>
      </button>
      <div class="tb-block">
        <div class="tb-label">Fold drive</div>
        <div class={`tb-value ${foldReady ? "good" : "muted"}`}>
          {foldReady ? "Ready" : `Refit ${formatDuration(state.foldReadyAt - state.time)}`}
        </div>
      </div>
      <div class="tb-block" title={`Next payment due ${formatDate(state.loan.nextDue)}`}>
        <div class="tb-label">Exchange note</div>
        <div class={`tb-value ${state.loan.behind ? "danger" : ""}`} title={state.loan.behind ? "A payment was missed: red until the next installment is paid on time" : undefined}>
          {state.loan.balance > 0 ? cr(state.loan.balance) : "Paid off"}
        </div>
      </div>
      {isOutlaw(state) && (
        <div class="tb-block" title="Helm wants you: the Intrepid won't let you dock, and the Exchange's enforcers are hunting you. Hail the Intrepid from outside to pay the fine.">
          <div class="tb-label">Standing</div>
          <div class="tb-value danger">Outlaw</div>
        </div>
      )}
      <div class="tb-spacer" />
      <button class="btn" onClick={onShip} title="Ship status: hold, specimens, vehicles, damage (I)">
        Ship
      </button>
      <button class="btn" onClick={onContracts} title="Contracts (K)">
        Contracts ({activeContracts})
      </button>
      <button class="btn" onClick={onClans} title="Clans: how each clan rates you (L)">
        Clans
      </button>
      <button class="btn" onClick={onCrew} title="Crew (O)">
        Crew
        {bankedPoints > 0 && (
          <span class="badge" title={`${bankedPoints} unspent perk point${bankedPoints === 1 ? "" : "s"}`}>
            {bankedPoints}
          </span>
        )}
        {alertLines.length > 0 && (
          <span class="badge badge-warn" role="img" aria-label="Crew needs attention" title={alertLines.join("\n")}>
            !
          </span>
        )}
      </button>
      <button class="btn" onClick={onCompendium} title="Compendium (B)">
        Compendium {compendiumTotals(state).all.found}/{compendiumTotals(state).all.total}
      </button>
      <button class="btn" onClick={onJournal} title="Journal (J)">
        Journal
      </button>
      <SoundButton />
      <button class="btn" onClick={onQuit} title="Return to title (progress is autosaved)">
        Title
      </button>
    </header>
  );
}

function locationLabel(state: GameState, world: World): string {
  const loc = state.location;
  if (loc.kind === "intrepid") return "Docked at the Intrepid";
  if (loc.kind === "deep") {
    const site = siteHere(state, world);
    return site ? `Deep space · ${site.name}` : `Deep space · ${dist(loc.pos, INTREPID_POS).toFixed(1)} ly from the Intrepid`;
  }
  const sys = world.system(loc.systemId).system;
  if (loc.kind === "surface") return `${world.body(loc.bodyId).body.name}, region ${activeRegion(state, world) + 1}`;
  if (loc.orbiting) return `Orbiting ${world.body(loc.orbiting).body.name}`;
  return `${sys.name} system`;
}
