/**
 * The system orrery: where the ship is, where everything else is, and how to get there.
 * Flight is animated with time compression; the sim only advances when the burn completes.
 */
import {
  callTow,
  damageWarning,
  diveOdds,
  drivesDead,
  isGiant,
  KIND_LABEL,
  knownOutposts,
  landingTiers,
  launchProbe,
  probeBlockers,
  scanMinutes,
  sensorsDead,
  towBlockers,
  towTerms,
  type Outpost,
} from "../../sim";
import { DEPTHS } from "../../data/probes";
import { cr, tonnes } from "../format";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  bodyProgress,
  clamp,
  doErrand,
  errandHere,
  ghostOrbitAU,
  flightPlan,
  flyTo,
  formatDuration,
  land,
  landingAccess,
  landingBlockers,
  scanBody,
  effectiveStats,
  shipPosition,
  SPECTRAL,
  SCAN_MINUTES,
  surveyMinutes,
  orbitalSensorTier,
  foldEdgeFraction,
  surveyBody,
  surfaceBurnFuel,
  type Body,
  type FlightTarget,
  type Vec2,
  wait,
} from "../../sim";
import { useSession, type GameSession } from "../session";
import { RescuePanel } from "../Rescue";
import { HuntDialog, HuntReport, huntWarned, OutlawRescue, runHunt } from "../Piracy";
import { offerTribute, RESPECT_TO_PACIFY, stripPlace, stripStanding, TRIBUTE_TO_PACIFY, tributeAboard } from "../../sim";
import { alienPlace, boardGhostShip, breakoutBlockers, breakoutHere, ghostHere, hasRealGuns, huntBlockers, quartermasterHere, quartermasterTarget, searchWreck, springQuartermaster, startBreakout, weekOdds, WRECK_SEARCH_HOURS, wreckHere } from "../../sim";
import { DeepSweepPanel } from "../DeepSweep";
import { Canvas } from "../Canvas";
import { drawOrrery, type FlightOverlay, type HitTarget, type Route } from "./system/draw";
import { BodyHeader, Environment, Exploration, ResourceSignatures } from "./system/BodyDetails";
import { ActionRail } from "../ActionRail";
import { audio } from "../audio/engine";
import { Section } from "../Section";
import { BodyList } from "./system/BodyList";
import { UI } from "../palette";
import {
  focusView,
  HOME_VIEW,
  isHomeView,
  makeProjection,
  nearestBodyId,
  panView,
  resolveView,
  zoomAt,
  zoomForBody,
  type ViewAnchor,
  type ViewState,
} from "./system/projection";
import { ProbePanel } from "./system/ProbePanel";
import { KnownDeposits, RegionPicker, bestRegion } from "./system/RegionPicker";
import { prefetchSurface } from "./surface/terrainImage";
import { contractTargets, fmtAU } from "./system/util";
import "./system.css";
import "../covenant.css";
import { worldPalette } from "../worldPalette";

/** The camera: a view plus the body it rides along with as game time passes (see ViewAnchor). */
interface Camera {
  view: ViewState;
  anchor: ViewAnchor | null;
}

const HOME_CAMERA: Camera = { view: HOME_VIEW, anchor: null };

/** Least zoom H gives when the ship is drifting between bodies (so centering on it is visible). */
const DRIFT_HOME_ZOOM = 3;
/** Whether the orbit map rings landable worlds (AW-247): a view setting, kept in this browser. */
const RINGS_KEY = "after-waking/landing-rings";

interface Flight {
  route: Route;
  label: string;
  startMs: number;
  durMs: number;
  /** How far along the route the animation goes: 1, or less when a raider is waiting (AW-20). */
  stop: number;
}

export function SystemView({ session }: { session: GameSession }) {
  useSession(session);
  const loc = session.state.location;
  if (loc.kind !== "space") return <div class="full panel">Not in a star system.</div>;
  return <SystemScreen key={loc.systemId} session={session} systemId={loc.systemId} />;
}

function SystemScreen({ session, systemId }: { session: GameSession; systemId: string }) {
  const { state, world } = session;
  const loc = state.location;
  const orbitingId = loc.kind === "space" ? loc.orbiting : null;
  const detail = world.system(systemId);
  const sys = detail.system;
  const stats = effectiveStats(state);

  const [selectedId, setSelectedId] = useState<string | null>(orbitingId);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [hoverEdge, setHoverEdge] = useState(false);
  // The hunt's warning (AW-297), until the captain has taken up piracy.
  const [huntOpen, setHuntOpen] = useState(false);
  const [huntEmpty, setHuntEmpty] = useState<string | null>(null);
  const [camera, setCameraState] = useState<Camera>(HOME_CAMERA);
  const [flying, setFlying] = useState(false);
  // The burn's rumble while the ship is under way, and the settle into orbit when it arrives (AW-31).
  useEffect(() => {
    if (!flying) return;
    const burn = audio.loop("burn");
    return () => {
      burn.stop();
      const loc = session.state.location;
      if (loc.kind === "space" && loc.orbiting && !session.state.encounter) audio.play("orbit");
    };
  }, [flying]);
  const [regionPick, setRegionPick] = useState<{ bodyId: string; region: number } | null>(null);

  const flightRef = useRef<Flight | null>(null);
  const timerRef = useRef(0);
  const sizeRef = useRef({ w: 800, h: 600 });
  /** The dimension the orrery is scaled to. Held while only the canvas height changes (the Archive strip), so the map keeps its size. */
  const fitRef = useRef({ w: 0, dim: 0 });
  const hitsRef = useRef<HitTarget[]>([]);
  const headingRef = useRef(-Math.PI / 2);
  const cameraRef = useRef<Camera>(HOME_CAMERA);
  /** Game time as last drawn (animated during a flight), for camera math between frames. */
  const drawTimeRef = useRef(state.time);
  const dragRef = useRef<{ sx: number; sy: number; lx: number; ly: number; moved: boolean } | null>(null);
  const stopDragRef = useRef<(() => void) | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const busy = session.busy || flying;
  const shipReal = shipPosition(state, world) as Vec2;
  const starDist = Math.hypot(shipReal.x, shipReal.y);
  const atEdge = starDist >= detail.edgeAU * foldEdgeFraction(state);

  // Recomputed per render (not per animation frame): exploration rings and contract markers.
  const progress = new Map(detail.bodies.map((b) => [b.id, bodyProgress(state, b)] as const));
  const targets = contractTargets(state);
  // The clans' outposts the captain knows of, by world (AW-23).
  const outpostsByBody = new Map<string, Outpost[]>();
  for (const o of knownOutposts(state, session.world)) outpostsByBody.set(o.bodyId, [...(outpostsByBody.get(o.bodyId) ?? []), o]);
  // The Covenant's errand here, if there is one; the missing-world kind also draws its empty orbit.
  const errand = errandHere(state, world);
  const ghostAU = errand?.def.kind === "missing-world" ? ghostOrbitAU(world, systemId) : null;

  const selected: Body | null = selectedId ? (detail.bodies.find((b) => b.id === selectedId) ?? null) : null;
  const orbitingSel = selected !== null && selected.id === orbitingId;
  const scanned = selected !== null && state.scannedBodies.includes(selected.id);

  const planRes = selected && !orbitingSel ? flightPlan(state, world, { bodyId: selected.id }) : null;
  const edgeRes = flightPlan(state, world, { edge: true });

  // Landing: default to the strongest unvisited region until the player picks one.
  const canPickRegion = orbitingSel && scanned && selected.regions > 0;
  const orbTier = selected ? orbitalSensorTier(state, selected.id) : 0;
  const defaultRegion = useMemo(
    () => (canPickRegion ? bestRegion(state, selected, orbTier, stats.drillMaxDepthM) : 0),
    [canPickRegion, selected, orbTier, stats.drillMaxDepthM, state.stats.landings, state.surveyedBodies.length],
  );
  const region = regionPick && selected && regionPick.bodyId === selected.id ? regionPick.region : defaultRegion;

  // --- flight ----------------------------------------------------------------------------

  const finishFlight = () => {
    const f = flightRef.current;
    if (!f) return;
    window.clearTimeout(timerRef.current);
    flightRef.current = null;
    setFlying(false);
    try {
      session.act((s, w) => flyTo(s, w, f.route.target), { timelapse: false }); // the flight itself was animated
    } finally {
      session.setBusy(false);
    }
    // The view keeps its zoom and pan through a burn: rebase a plain anchor onto the arrival time so
    // the bodies' flight-long drift isn't applied as a jump. A followed body is already continuous.
    const cam = cameraRef.current;
    if (cam.anchor && !cam.anchor.follow) setCamera({ view: cam.view, anchor: { ...cam.anchor, t: session.state.time } });
    session.setBusy(false);
  };

  const startFlight = (target: FlightTarget) => {
    if (session.busy) return;
    const planned = flightPlan(session.state, session.world, target);
    if (!planned.ok) {
      session.notify(planned.reason, "error");
      return;
    }
    const plan = planned.value;
    if (plan.fuel > session.state.ship.fuel) {
      session.notify(`Needs ${plan.fuel} fuel for the burn; tanks hold ${session.state.ship.fuel.toFixed(1)}.`, "error");
      return;
    }
    const label = "bodyId" in target ? session.world.body(target.bodyId).body.name : "the system edge";
    // A raider on the route stops the burn short; only the animation knows (route previews stay spoiler-free).
    const stop = plan.contact ? plan.contact.fraction : 1;
    // 0.8 s of real time per game hour (min ~1 s, max ~10 s). The camera eases, so outer legs look slower.
    const durMs = clamp((plan.minutes * stop) / 60, 1.2, 12) * 800;
    flightRef.current = {
      route: {
        target,
        plan,
        startReal: shipPosition(session.state, session.world) as Vec2,
        startBodyId: orbitingId,
        startTime: session.state.time,
      },
      label,
      startMs: performance.now(),
      durMs,
      stop,
    };
    setHoverEdge(false);
    setHoverId(null);
    session.setBusy(true);
    setFlying(true);
    timerRef.current = window.setTimeout(finishFlight, durMs);
  };

  // A burn the debrief asked to pick back up after a contact (AW-20).
  useEffect(() => {
    const target = session.resumeRequest;
    if (!target || session.busy || flying || session.state.encounter) return;
    session.resumeRequest = null;
    startFlight(target);
  });

  // Leaving mid-burn cancels it; the sim was never advanced, so nothing is lost.
  useEffect(
    () => () => {
      stopDragRef.current?.();
      if (flightRef.current) {
        window.clearTimeout(timerRef.current);
        flightRef.current = null;
        session.setBusy(false);
      }
    },
    [],
  );

  // --- map interaction -------------------------------------------------------------------

  const pick = (x: number, y: number): string | null => {
    let best: string | null = null;
    let bestGap = 8;
    for (const h of hitsRef.current) {
      const gap = Math.hypot(h.x - x, h.y - y) - h.r;
      if (gap < bestGap) {
        bestGap = gap;
        best = h.id;
      }
    }
    return best;
  };

  const select = (id: string | null) => {
    if (!busy) setSelectedId(id);
  };

  const setCamera = (c: Camera) => {
    cameraRef.current = c;
    setCameraState(c);
  };

  /** The time the camera's anchor is measured against right now. */
  const cameraTime = (anchor: ViewAnchor | null) => (anchor?.follow ? drawTimeRef.current : session.state.time);

  /** The view as it is on screen right now, with the anchor's drift applied. */
  const currentView = (): ViewState => {
    const { anchor, view } = cameraRef.current;
    return resolveView(sizeRef.current.w, sizeRef.current.h, detail, view, anchor, cameraTime(anchor), fitRef.current.dim || undefined);
  };

  /** Adopt `next` (derived from currentView) as the new view, anchored to what's under the center. */
  const commitView = (next: ViewState) => {
    const { w, h } = sizeRef.current;
    const prev = cameraRef.current.anchor;
    if (isHomeView(next)) return setCamera(HOME_CAMERA);
    if (prev?.follow) return setCamera({ view: next, anchor: { bodyId: prev.bodyId, t: drawTimeRef.current, follow: true } });
    const t = session.state.time;
    const id = nearestBodyId(w, h, detail, next, t, fitRef.current.dim || undefined);
    setCamera({ view: next, anchor: id ? { bodyId: id, t, follow: false } : null });
  };

  const zoomBy = (factor: number, x = sizeRef.current.w / 2, y = sizeRef.current.h / 2) =>
    commitView(zoomAt(currentView(), sizeRef.current.w, sizeRef.current.h, x, y, factor));

  const zoomToSelected = () => {
    if (!selected) return;
    const { w, h } = sizeRef.current;
    const t = drawTimeRef.current;
    setCamera({
      view: focusView(w, h, detail, selected, t, zoomForBody(w, h, detail, selected), fitRef.current.dim || undefined),
      anchor: { bodyId: selected.id, t, follow: true },
    });
  };

  /** H = home: orbiting a body, zoom to it like "Zoom to body"; drifting, pan to the ship's own position. */
  const goHome = () => {
    if (busy) return;
    const { w, h } = sizeRef.current;
    const fitDim = fitRef.current.dim || undefined;
    const orbited = orbitingId ? detail.bodies.find((b) => b.id === orbitingId) : undefined;
    if (orbited) {
      const t = drawTimeRef.current;
      setCamera({
        view: focusView(w, h, detail, orbited, t, zoomForBody(w, h, detail, orbited), fitDim),
        anchor: { bodyId: orbited.id, t, follow: true },
      });
      return;
    }
    const zoom = Math.max(currentView().zoom, DRIFT_HOME_ZOOM);
    const p = makeProjection(w, h, { zoom, panX: 0, panY: 0 }, detail, fitDim).toScreen(shipReal);
    const limit = (Math.min(w, h) / 2) * zoom;
    const clampPan = (v: number) => Math.max(-limit, Math.min(limit, v));
    commitView({ zoom, panX: clampPan(w / 2 - p.x), panY: clampPan(h / 2 - p.y) });
  };
  const homeRef = useRef(goHome);
  homeRef.current = goHome;

  // Landing rings on the orbit map (AW-247): a per-player view setting, remembered in this browser.
  const [landingRings, setLandingRings] = useState(() => {
    try {
      return localStorage.getItem(RINGS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleRings = () => {
    const on = !landingRings;
    setLandingRings(on);
    try {
      localStorage.setItem(RINGS_KEY, on ? "1" : "0");
    } catch {
      // Not remembered; it still works for this visit.
    }
  };
  const toggleRingsRef = useRef(toggleRings);
  toggleRingsRef.current = toggleRings;
  const tiers = landingTiers(state, world, detail.system.id);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const el = ev.target;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return;
      if ((ev.key === "h" || ev.key === "H") && !session.state.encounter && !session.encounterDebrief) homeRef.current();
      // G for ground: the landing rings (AW-247).
      if (ev.key === "g" || ev.key === "G") toggleRingsRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [session]);

  // Left or middle button drag pans; a press that barely moves is still a click and selects.
  const onMouseDown = (ev: MouseEvent) => {
    if ((ev.button !== 0 && ev.button !== 1) || !(ev.target instanceof HTMLCanvasElement)) return;
    if (ev.button === 1) ev.preventDefault(); // no browser autoscroll
    const d = { sx: ev.clientX, sy: ev.clientY, lx: ev.clientX, ly: ev.clientY, moved: false };
    dragRef.current = d;
    const move = (e: MouseEvent) => {
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
      if (!d.moved) wrapRef.current?.classList.add("dragging");
      d.moved = true;
      commitView(panView(currentView(), sizeRef.current.w, sizeRef.current.h, e.clientX - d.lx, e.clientY - d.ly));
      d.lx = e.clientX;
      d.ly = e.clientY;
    };
    const stop = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      wrapRef.current?.classList.remove("dragging");
      stopDragRef.current = null;
    };
    const up = () => {
      stop();
      // the click event fires right after mouseup; let it see `moved` before clearing
      setTimeout(() => {
        if (dragRef.current === d) dragRef.current = null;
      }, 0);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    stopDragRef.current = stop;
  };

  // --- drawing ---------------------------------------------------------------------------

  const mkRoute = (target: FlightTarget, plan: Route["plan"]): Route => ({
    target,
    plan,
    startReal: shipReal,
    startBodyId: orbitingId,
    startTime: state.time,
  });
  let idleRoute: Route | null = null;
  if (!flying) {
    if (hoverEdge && edgeRes.ok && !atEdge) idleRoute = mkRoute({ edge: true }, edgeRes.value);
    else if (selected && planRes?.ok) idleRoute = mkRoute({ bodyId: selected.id }, planRes.value);
  }

  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, timeMs: number) => {
    sizeRef.current = { w, h };
    if (w > 10 && h > 10 && (fitRef.current.dim === 0 || fitRef.current.w !== w)) fitRef.current = { w, dim: Math.min(w, h) };
    const fitDim = fitRef.current.dim || undefined;
    const f = flightRef.current;
    let time = state.time;
    let flight: FlightOverlay | null = null;
    let route = idleRoute;
    if (f) {
      const raw = clamp((performance.now() - f.startMs) / f.durMs, 0, 1);
      const eased = raw * raw * (3 - 2 * raw) * f.stop; // f.stop < 1: the ship halts partway along the route
      const { plan, startTime } = f.route;
      time = startTime + eased * plan.minutes;
      flight = { progress: eased, raw, rate: ((plan.minutes * f.stop * 60) / (f.durMs / 1000)) * 6 * raw * (1 - raw), label: f.label };
      route = f.route;
    }
    drawTimeRef.current = time;
    const result = drawOrrery(ctx, w, h, {
      state,
      world,
      detail,
      view: resolveView(w, h, detail, camera.view, camera.anchor, camera.anchor?.follow ? time : state.time, fitDim),
      fitDim,
      time,
      timeMs,
      selectedId: selected?.id ?? null,
      hoverId,
      shipReal,
      route,
      flight,
      heading: headingRef.current,
      progress,
      targets,
      outposts: new Set(outpostsByBody.keys()),
      // Their ships, about their world, once you've seen them (AW-279).
      alienShipsAt:
        state.aliens?.systemSeen !== undefined && alienPlace(session.world)?.systemId === systemId
          ? alienPlace(session.world)!.bodyId
          : // The strip-fleet's net around the world they're stripping (AW-315).
            state.stripFleet?.seenAt !== undefined && stripPlace(session.world)?.systemId === systemId
            ? stripPlace(session.world)!.bodyId
            : null,
      alienShipsStrip: !!stripPlace(session.world),
      ghostAU,
      landing: landingRings ? tiers : null,
    });
    hitsRef.current = result.hits;
    headingRef.current = result.heading;
  };

  // --- render ----------------------------------------------------------------------------

  const edgeFuelShort = edgeRes.ok && edgeRes.value.fuel > state.ship.fuel;
  const planFuelShort = planRes?.ok === true && planRes.value.fuel > state.ship.fuel;
  const access = selected ? landingAccess(selected, stats.ratings) : null;
  const landBlockers = canPickRegion && access?.ok ? landingBlockers(state, world, region) : [];
  // Start drawing the region about to be landed in (and its neighbors) now, so the surface is ready when it opens.
  const prefetchBodyId = canPickRegion && access?.ok && selected ? selected.id : null;
  useEffect(() => {
    if (prefetchBodyId === null) return;
    const body = world.body(prefetchBodyId).body;
    prefetchSurface(world.surface(prefetchBodyId), worldPalette(body), { seed: state.seed, gen: state.worldGen ?? 1 }, region);
  }, [world, prefetchBodyId, region]);

  return (
    <>
      <div class="viewport sys-viewport" ref={wrapRef} onMouseDown={onMouseDown}>
        <Canvas
          draw={draw}
          animate={flying}
          class={hoverId && !busy ? "sys-pointer" : ""}
          onClick={(x, y) => {
            if (dragRef.current?.moved) return;
            select(pick(x, y));
          }}
          onMove={(x, y) => {
            if (dragRef.current?.moved) return;
            const id = busy ? null : pick(x, y);
            if (id !== hoverId) setHoverId(id);
          }}
          onLeave={() => setHoverId(null)}
          onWheel={(dy, x, y) => zoomBy(Math.exp(-dy * 0.0016), x, y)}
        />
        <div class="viewport-tools">
          <button class="btn" onClick={() => zoomBy(1.6)} title="Zoom in">
            +
          </button>
          <button class="btn" onClick={() => zoomBy(1 / 1.6)} title="Zoom out">
            −
          </button>
          <button
            class="btn"
            onClick={zoomToSelected}
            disabled={!selected || busy}
            title={selected ? `Center and zoom in on ${selected.name}${selected.moonIds.length > 0 ? " and its moons" : ""}` : "Select a body first"}
          >
            Zoom to body
          </button>
          <button class="btn" onClick={() => setCamera(HOME_CAMERA)} disabled={isHomeView(camera.view)} title="Reset view (zoom and pan)">
            Reset view
          </button>
          <button
            class={`btn ${landingRings ? "primary" : ""}`}
            aria-pressed={landingRings}
            onClick={toggleRings}
            title="Ring the worlds your ship can land on (G)"
          >
            Landing
          </button>
        </div>
        {landingRings && (
          <div class="sys-legend">
            <span>
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <circle cx="7" cy="7" r="5.5" fill="none" stroke={UI.good} stroke-width="2" />
              </svg>
              land now
            </span>
            <span>
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <circle cx="7" cy="7" r="5.5" fill="none" stroke={UI.good} stroke-opacity="0.6" stroke-width="1.5" stroke-dasharray="3 3" />
              </svg>
              needs better gear
            </span>
            <span>no ring: can't land, or not scanned</span>
          </div>
        )}
        <ActionRail
          busy={busy}
          groups={[
            {
              label: "Ship",
              actions: [
                {
                  id: "edge",
                  icon: "edge" as const,
                  label: "Fly to system edge",
                  detail: edgeRes.ok
                    ? `Out past the fold limit to fold: ${fmtAU(edgeRes.value.distanceAU)} AU, ${formatDuration(edgeRes.value.minutes)}, ${edgeRes.value.fuel} fuel.`
                    : "Out past the fold limit, to fold.",
                  blocked: atEdge ? "Already clear to fold." : !edgeRes.ok ? edgeRes.reason : edgeFuelShort ? `The edge burn needs ${edgeRes.value.fuel} fuel.` : null,
                  onClick: () => startFlight({ edge: true }),
                  onHover: (on) => setHoverEdge(on),
                },
                ...(state.time < state.foldReadyAt
                  ? [
                      {
                        id: "refit",
                        icon: "clock" as const,
                        label: `Hold for the refit (${formatDuration(state.foldReadyAt - state.time)})`,
                        detail: "Hold position and let the fold drive finish its refit.",
                        onClick: () => session.act((s) => wait(s, s.foldReadyAt - s.time)),
                      },
                    ]
                  : []),
                // Dead drives (AW-263): Helm sends a tug.
                ...(drivesDead(state)
                  ? [
                      {
                        id: "tow",
                        icon: "tow" as const,
                        label: `Call a Helm tow (${towTerms(state, world).cr.toLocaleString()} cr)`,
                        detail: `A tug hauls the ship home to the Intrepid in ${formatDuration(towTerms(state, world).minutes)}. Helm puts it on your account, paid off when you dock with credits to spare, and thinks a little less of you for it.`,
                        blocked: towBlockers(state, world)[0] ?? null,
                        onClick: () => session.act((s, w) => callTow(s, w)),
                      },
                    ]
                  : []),
                { id: "starmap", icon: "starmap" as const, label: "Star map", hotkey: "M", detail: "Plot a fold to another star.", onClick: () => session.go("starmap") },
                // A den's breakout (AW-297): over the station's world, with the job signed.
                ...(breakoutHere(state, world)
                  ? [
                      {
                        id: "breakout",
                        icon: "hunt" as const,
                        tone: "danger" as const,
                        label: "Break them out",
                        detail: "Come in over the patrol station. Its cutter will fight; beat it and spring the den's people. Helm will know who did it.",
                        blocked: breakoutBlockers(state, world)[0] ?? null,
                        onClick: () =>
                          session.confirm({
                            title: "Attack a Helm patrol station?",
                            text: "Its cutter will fight, and Helm will treat you as an outlaw for this.",
                            confirmLabel: "Attack",
                            tone: "danger",
                            onConfirm: () => session.act((s, w) => startBreakout(s, w)),
                          }),
                      },
                    ]
                  : []),
                // Harrow's trail (AW-297): the shuttle's wreck, the quartermaster's station, the ghost ship.
                ...(wreckHere(state, world)
                  ? [
                      {
                        id: "wreck",
                        icon: "scan" as const,
                        label: "Search the shuttle's wreck",
                        detail: `Harrow's shuttle is out here somewhere, gutted. Finding it and going through what's left takes ${WRECK_SEARCH_HOURS} hours.`,
                        onClick: () => session.act((s, w) => searchWreck(s, w)),
                      },
                    ]
                  : []),
                ...(quartermasterHere(state, world)
                  ? [
                      {
                        id: "quartermaster",
                        icon: "hunt" as const,
                        tone: "danger" as const,
                        label: "Spring the quartermaster",
                        detail: `Come in over ${quartermasterTarget(world)} for Ivo Brandt. Its cutter will fight. Helm will know who did it.`,
                        onClick: () =>
                          session.confirm({
                            title: `Attack ${quartermasterTarget(world)}?`,
                            text: "Its cutter will fight, and Helm will treat you as an outlaw for this.",
                            confirmLabel: "Attack",
                            tone: "danger",
                            onConfirm: () => session.act((s, w) => springQuartermaster(s, w)),
                          }),
                      },
                    ]
                  : []),
                ...(ghostHere(state, world)
                  ? [
                      {
                        id: "ghost",
                        icon: "hunt" as const,
                        tone: "danger" as const,
                        label: "Close with the Long Goodbye",
                        detail: "Harrow's ship drifts somewhere in this system. Whoever else is out here looking for her won't want company.",
                        onClick: () => session.act((s, w) => boardGhostShip(s, w)),
                      },
                    ]
                  : []),
                // Piracy (AW-297): only for a ship with real guns, and quiet about it.
                ...(hasRealGuns(state)
                  ? [
                      {
                        id: "hunt",
                        icon: "hunt" as const,
                        label: "Hunt for a merchant",
                        detail: `Lie in wait in the lanes for up to a week (about ${Math.round(weekOdds(world, systemId) * 100)}% to find a ship worth taking). Piracy: there's no easy way back.`,
                        blocked: huntBlockers(state, world)[0] ?? null,
                        onClick: () => (huntWarned(session) ? runHunt(session, setHuntEmpty) : setHuntOpen(true)),
                      },
                    ]
                  : []),
              ],
            },
            {
              label: "World",
              actions: selected
                ? [
                    ...(!orbitingSel && planRes
                      ? [
                          {
                            id: "engage",
                            icon: "fly" as const,
                            label: `Fly to ${selected.name}`,
                            detail: planRes.ok ? `${fmtAU(planRes.value.distanceAU)} AU, ${formatDuration(planRes.value.minutes)}, ${planRes.value.fuel} fuel, into orbit.` : undefined,
                            blocked: !planRes.ok ? planRes.reason : planFuelShort ? `This burn needs ${planRes.value.fuel} fuel.` : null,
                            onClick: () => startFlight({ bodyId: selected.id }),
                          },
                        ]
                      : []),
                    ...(orbitingSel && !scanned
                      ? [
                          {
                            id: "scan",
                            icon: "scan" as const,
                            label: `Scan (${formatDuration(scanMinutes(state))})`,
                            detail: "A full sensor sweep profiles the world and its regions.",
                            blocked: sensorsDead(state) ? "The sensors are knocked out: the Intrepid's yard can repair them." : null,
                            onClick: () => session.act((s, w) => scanBody(s, w)),
                          },
                        ]
                      : []),
                    ...(orbitingSel && scanned && selected.regions > 0 && !state.surveyedBodies.includes(selected.id)
                      ? [
                          {
                            id: "survey",
                            icon: "survey" as const,
                            label: `Detailed survey (${formatDuration(surveyMinutes(state))})`,
                            detail: "Sharpens the region readings from orbit; no landing needed.",
                            blocked: sensorsDead(state) ? "The sensors are knocked out: the Intrepid's yard can repair them." : null,
                            onClick: () => session.act((s, w) => surveyBody(s, w)),
                          },
                        ]
                      : []),
                    // An atmospheric probe (AW-261): one button, a menu of depths with their odds.
                    ...(isGiant(selected) && stats.probeCapacity > 0
                      ? [
                          {
                            id: "probe",
                            icon: "probe" as const,
                            label: `Launch a probe (${state.ship.probes ?? 0} in the bay)`,
                            detail: "Pick a depth: deeper layers hold rarer gases, and lose more probes.",
                            blocked: !orbitingSel
                              ? `Enter orbit around ${selected.name} to launch a probe.`
                              : !scanned
                                ? "Scan the giant first."
                                : (probeBlockers(state, world)[0] ?? null),
                            onClick: () => {},
                            menu: (scanned ? diveOdds(state, world, selected) : []).map((o) => {
                              const band = DEPTHS[o.depth - 1];
                              return {
                                id: `d${o.depth}`,
                                label: `${band?.name ?? `Depth ${o.depth}`} · ${(band?.km ?? 0).toLocaleString()} km`,
                                detail: `${Math.round(o.risk * 100)}% lost · ${o.estimated ? "est. " : ""}~${tonnes(o.tonnes)} (~${cr(o.value)}) · ${o.hours} h`,
                                blocked: o.blocked,
                                onClick: () => session.act((s, w) => launchProbe(s, w, o.depth), { timelapse: false }),
                              };
                            }),
                          },
                        ]
                      : []),
                    ...(orbitingSel && scanned && selected.regions > 0 && access?.ok
                      ? [
                          {
                            id: "land",
                            icon: "land" as const,
                            label: `Land in region ${region + 1} (${surfaceBurnFuel(state, selected).toFixed(1)} fuel)`,
                            detail: `Descent burns ${surfaceBurnFuel(state, selected).toFixed(1)} fuel; lifting off again costs the same. Pick the region on the chart.`,
                            blocked: landBlockers[0] ?? null,
                            onClick: () => session.act((s, w) => land(s, w, region)),
                          },
                        ]
                      : []),
                  ]
                : [],
            },
          ]}
        />
        {flying && (
          <button class="btn sys-skip" onClick={finishFlight}>
            Skip ▸▸
          </button>
        )}
        <div class="viewport-hint">
          Drag to pan · scroll to zoom · click to select · H home (center on ship) · G landing rings · radial scale is logarithmic, moon orbits are exaggerated
        </div>
      </div>

      {huntOpen && <HuntDialog session={session} onClose={() => setHuntOpen(false)} onEmpty={setHuntEmpty} />}
      {huntEmpty && <HuntReport text={huntEmpty} onClose={() => setHuntEmpty(null)} />}
      <aside class="side sys-side">
        <RescuePanel session={session} busy={busy} />
        <OutlawRescue session={session} busy={busy} />
        <Section
          id="sys-system"
          level={2}
          title={sys.name}
          summary={orbitingId ? `orbiting ${world.body(orbitingId).body.name}${atEdge ? " · clear to fold" : ""}` : `${fmtAU(starDist)} AU out${atEdge ? " · clear to fold" : ""}`}
        >
          <div class="sys-star muted small">
            <span class="sys-star-dot" style={{ background: SPECTRAL[sys.spectral].color }} />
            {!sys.charted && `${sys.catalog} · `}
            {SPECTRAL[sys.spectral].label} · class {sys.spectral} ·{" "}
            {foldEdgeFraction(state) < 0.9
              ? `edge ${fmtAU(detail.edgeAU)} AU, folds from ${fmtAU(detail.edgeAU * foldEdgeFraction(state))} AU`
              : `fold limit ${fmtAU(detail.edgeAU)} AU`}
          </div>
          <div class="sys-status">
            {orbitingId ? (
              <>
                Orbiting <span class="accent">{world.body(orbitingId).body.name}</span>
              </>
            ) : (
              <>
                Drifting, <span class="accent">{fmtAU(starDist)} AU</span> from {sys.name}
              </>
            )}
            {atEdge && <span class="good"> · Clear to fold</span>}
          </div>
          {edgeFuelShort && edgeRes.ok && <div class="danger small">The edge burn needs {edgeRes.value.fuel} fuel.</div>}
          {damageWarning(state) && <div class="danger small sys-damage">{damageWarning(state)}</div>}
        </Section>

        <DeepSweepPanel session={session} busy={busy} />

        {stripPlace(world)?.systemId === systemId && state.stripFleet?.seenAt !== undefined && <StripFleetPanel session={session} busy={busy} />}

        {errand && (
          <section class="panel covenant-card">
            <h3>
              <span class="covenant-glyph" aria-hidden="true" /> The Covenant's errand
            </h3>
            <div class="small">{errand.title}</div>
            <button
              class="btn covenant-btn"
              disabled={busy || !!state.encounter}
              title={`Takes about ${formatDuration((errand.def.hours ?? 4) * 60)}`}
              onClick={() => session.act((s, w) => doErrand(s, w))}
            >
              {errand.def.action} <span class="muted">({formatDuration((errand.def.hours ?? 4) * 60)})</span>
            </button>
          </section>
        )}

        <Section
          id="sys-bodies"
          title="Bodies"
          summary={`${state.scannedBodies.filter((id) => id.startsWith(`${systemId}.`)).length}/${detail.bodies.length} scanned`}
        >
          <BodyList
            detail={detail}
            time={state.time}
            shipPos={shipReal}
            nicknames={state.nicknames}
            scanned={state.scannedBodies}
            orbitingId={orbitingId}
            selectedId={selected?.id ?? null}
            hoverId={hoverId}
            progress={progress}
            targets={targets}
            outposts={outpostsByBody}
            signalBodyId={state.aliens?.signalSeen !== undefined && alienPlace(session.world)?.systemId === systemId ? alienPlace(session.world)!.bodyId : null}
            tiers={tiers}
            onSelect={select}
            onHover={(id) => !busy && setHoverId(id)}
          />
        </Section>

        {/* The selected world (docs/ui_design.md): everything below is about it, broad to detailed. */}
        {selected && (
          <>
            <Section id="sys-world" level={2} title={selected.name} summary={KIND_LABEL[selected.kind]} revealKey={selected.id}>
              <BodyHeader body={selected} detail={detail} scanned={scanned} session={session} onClear={() => select(null)} />
              {!scanned && (
                <div class="sys-unscanned muted small">
                  Unscanned: {orbitingSel ? "scan it (on the toolbar) to reveal its environment and resources." : "enter orbit and scan to reveal its environment and resources."}
                </div>
              )}
            </Section>

            <Exploration
              state={state}
              progress={progress.get(selected.id) ?? bodyProgress(state, selected)}
              contracts={targets.get(selected.id) ?? []}
              outposts={outpostsByBody.get(selected.id) ?? []}
            />

            {!orbitingSel && planRes && (
              <Section
                id="sys-flight"
                title="Flight"
                summary={planRes.ok ? `${fmtAU(planRes.value.distanceAU)} AU · ${formatDuration(planRes.value.minutes)} · ${planRes.value.fuel} fuel` : "can't plot"}
              >
                {planRes.ok ? (
                  <>
                    <dl class="kv">
                      <dt>Distance</dt>
                      <dd>{fmtAU(planRes.value.distanceAU)} AU</dd>
                      <dt>Travel time</dt>
                      <dd>{formatDuration(planRes.value.minutes)}</dd>
                      <dt>Fuel</dt>
                      <dd class={planFuelShort ? "danger" : ""}>
                        {planRes.value.fuel} <span class="muted">of {state.ship.fuel.toFixed(1)}</span>
                      </dd>
                    </dl>
                    {planFuelShort && <ul class="blockers"><li>Not enough fuel for this burn.</li></ul>}
                  </>
                ) : (
                  <div class="danger small">{planRes.reason}</div>
                )}
              </Section>
            )}

            {scanned && selected.regions > 0 && (
              <Section
                id="sys-regions"
                title={orbitingSel && access?.ok ? "Landing" : "Surface regions"}
                summary={`region ${region + 1} of ${selected.regions}${orbitingSel && access?.ok ? " · ready to land" : ""}`}
              >
                {access && !access.ok && (
                  <>
                    <div class="danger small">{orbitingSel ? "Can't land with the current ship:" : "Your ship can't land here:"}</div>
                    <ul class="blockers">
                      {access.reasons.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  </>
                )}
                {orbitingSel && !state.surveyedBodies.includes(selected.id) && (
                  <div class="muted small sys-survey">
                    A detailed survey (on the toolbar) sharpens these readings and, with penetrating sensors, counts only seams your drill can
                    reach. Rover sensors also reach farther on this world.{access && !access.ok && " It needs no landing: it's flown from orbit."}
                  </div>
                )}
                <RegionPicker
                  session={session}
                  body={selected}
                  state={state}
                  world={world}
                  sensorTier={orbTier}
                  reachM={stats.drillMaxDepthM}
                  selected={region}
                  landable={orbitingSel && !!access?.ok}
                  remote={!orbitingSel}
                  onSelect={(r) => setRegionPick({ bodyId: selected.id, region: r })}
                  action={
                    orbitingSel &&
                    access?.ok &&
                    landBlockers.length > 0 && (
                      <ul class="blockers">
                        {landBlockers.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    )
                  }
                />
              </Section>
            )}
            {orbitingSel && scanned && access?.ok && selected.regions === 0 && <div class="panel muted small">Nothing to set down on.</div>}

            {scanned && selected.regions > 0 && (
              <KnownDeposits state={state} world={world} body={selected} selected={region} onSelect={(r) => setRegionPick({ bodyId: selected.id, region: r })} />
            )}

            <ProbePanel session={session} body={selected} orbiting={orbitingSel} scanned={scanned} busy={busy} />

            {scanned && <Environment body={selected} ratings={stats.ratings} state={state} />}
            {scanned && <ResourceSignatures body={selected} />}
          </>
        )}
      </aside>
    </>
  );
}

/** The strip-fleet at their star (AW-315): what they think of you, and tribute laid out for them. */
function StripFleetPanel({ session, busy }: { session: GameSession; busy: boolean }) {
  const { state, world } = session;
  const st = stripStanding(state);
  if (!st) return null;
  const aboard = tributeAboard(state);
  const place = stripPlace(world);
  return (
    <section class="panel strip-card">
      <h3>The strip-fleet</h3>
      <p class="small muted">
        They are taking {place ? world.body(place.bodyId).body.name : "a world"} apart, and they don't talk. They want tribute, ore and plicite,
        and they respect a ship that beats theirs.
      </p>
      {st.pacified ? (
        <p class="small good">They've stood down. Their ships let you pass, and the hunt is over.</p>
      ) : (
        <>
          <dl class="kv">
            <dt>Respect</dt>
            <dd>
              {st.respect} of {RESPECT_TO_PACIFY} <span class="muted small">(their ships beaten)</span>
            </dd>
            <dt>Tribute</dt>
            <dd>
              {cr(st.tribute)} of {cr(TRIBUTE_TO_PACIFY)}
            </dd>
          </dl>
          {st.stubbornKnown && <p class="small danger">They take everything and want more. Tribute only buys time with this fleet.</p>}
          <button
            class="btn"
            disabled={busy || aboard.tonnes <= 0}
            title={aboard.tonnes > 0 ? "Jettison every tonne of ore and plicite toward their net" : "You have no ore or plicite aboard"}
            onClick={() => session.act((s, w) => offerTribute(s, w))}
          >
            Offer tribute{aboard.tonnes > 0 ? `: ${tonnes(aboard.tonnes)} of ore and plicite (${cr(aboard.value)})` : ""}
          </button>
        </>
      )}
    </section>
  );
}
