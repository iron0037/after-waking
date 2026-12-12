/**
 * A look inside a star system from the star map (AW-346): the orrery and what you know of its worlds, read-only.
 * Click around, read the details, then "Back to star map". Nothing here can be flown, scanned or landed on.
 */
import { useEffect, useRef, useState } from "preact/hooks";
import { bodyProgress, distanceLy, effectiveStats, KIND_LABEL, knownOutposts, landingTiers, currentSystemId, type Body, type Outpost } from "../../sim";
import { SPECTRAL } from "../../sim/galaxy";
import { ActionRail } from "../ActionRail";
import { Canvas } from "../Canvas";
import { Section } from "../Section";
import { useSession, type GameSession } from "../session";
import { BodyHeader, Environment, Exploration, ResourceSignatures } from "./system/BodyDetails";
import { BodyList } from "./system/BodyList";
import { drawOrrery, type HitTarget } from "./system/draw";
import { HOME_VIEW, isHomeView, panView, zoomAt, type ViewState } from "./system/projection";
import { KnownDeposits } from "./system/RegionPicker";
import { contractTargets } from "./system/util";
import "./system.css";

const STAR_CENTER = { x: 0, y: 0 };

export function SystemPeek({ session, systemId, onBack }: { session: GameSession; systemId: string; onBack: () => void }) {
  useSession(session);
  const { state, world } = session;
  const detail = world.system(systemId);
  const sys = detail.system;
  const stats = effectiveStats(state);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [view, setViewState] = useState<ViewState>(HOME_VIEW);
  const viewRef = useRef<ViewState>(HOME_VIEW);
  const sizeRef = useRef({ w: 800, h: 600 });
  const fitRef = useRef({ w: 0, dim: 0 });
  const hitsRef = useRef<HitTarget[]>([]);
  const dragRef = useRef<{ lx: number; ly: number; sx: number; sy: number; moved: boolean } | null>(null);
  const backRef = useRef(onBack);
  backRef.current = onBack;

  const setView = (v: ViewState) => {
    viewRef.current = v;
    setViewState(v);
  };

  // Escape or H goes back to the chart.
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
      if (ev.key === "Escape" || ev.key === "h" || ev.key === "H") {
        ev.stopImmediatePropagation();
        backRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const progress = new Map(detail.bodies.map((b) => [b.id, bodyProgress(state, b)] as const));
  const targets = contractTargets(state);
  const outpostsByBody = new Map<string, Outpost[]>();
  for (const o of knownOutposts(state, world)) if (o.systemId === systemId) outpostsByBody.set(o.bodyId, [...(outpostsByBody.get(o.bodyId) ?? []), o]);
  const tiers = landingTiers(state, world, systemId);
  const selected: Body | null = selectedId ? (detail.bodies.find((b) => b.id === selectedId) ?? null) : null;
  const scanned = selected !== null && state.scannedBodies.includes(selected.id);
  const scannedCount = detail.bodies.filter((b) => state.scannedBodies.includes(b.id)).length;
  const from = currentSystemId(state);
  const ly = from ? distanceLy(world.galaxy, from, systemId) : null;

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

  const zoomBy = (factor: number, x = sizeRef.current.w / 2, y = sizeRef.current.h / 2) => setView(zoomAt(viewRef.current, sizeRef.current.w, sizeRef.current.h, x, y, factor));

  const onMouseDown = (ev: MouseEvent) => {
    if ((ev.button !== 0 && ev.button !== 1) || !(ev.target instanceof HTMLCanvasElement)) return;
    if (ev.button === 1) ev.preventDefault();
    const d = { sx: ev.clientX, sy: ev.clientY, lx: ev.clientX, ly: ev.clientY, moved: false };
    dragRef.current = d;
    const move = (e: MouseEvent) => {
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
      d.moved = true;
      setView(panView(viewRef.current, sizeRef.current.w, sizeRef.current.h, e.clientX - d.lx, e.clientY - d.ly));
      d.lx = e.clientX;
      d.ly = e.clientY;
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      setTimeout(() => {
        if (dragRef.current === d) dragRef.current = null;
      }, 0);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, timeMs: number) => {
    sizeRef.current = { w, h };
    if (w > 10 && h > 10 && (fitRef.current.dim === 0 || fitRef.current.w !== w)) fitRef.current = { w, dim: Math.min(w, h) };
    const result = drawOrrery(ctx, w, h, {
      state,
      world,
      detail,
      view,
      fitDim: fitRef.current.dim || undefined,
      time: state.time,
      timeMs,
      selectedId,
      hoverId,
      shipReal: STAR_CENTER,
      noShip: true,
      route: null,
      flight: null,
      heading: 0,
      progress,
      targets,
      outposts: new Set(outpostsByBody.keys()),
      landing: tiers,
    });
    hitsRef.current = result.hits;
  };

  return (
    <>
      <div class="viewport sys-viewport sys-peek" onMouseDown={onMouseDown}>
        <Canvas
          draw={draw}
          class={hoverId ? "sys-pointer" : ""}
          onClick={(x, y) => {
            if (dragRef.current?.moved) return;
            setSelectedId(pick(x, y));
          }}
          onMove={(x, y) => {
            if (dragRef.current?.moved) return;
            const id = pick(x, y);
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
          <button class="btn" onClick={() => setView(HOME_VIEW)} disabled={isHomeView(view)} title="Reset view (zoom and pan)">
            Reset view
          </button>
        </div>
        <div class="sys-peek-banner">Looking in from the star map: {sys.name}</div>
        <ActionRail
          groups={[
            {
              label: "Star map",
              actions: [{ id: "back", icon: "home" as const, label: "Back to star map", hotkey: "Esc", detail: "Close this look inside and return to the chart.", onClick: onBack }],
            },
          ]}
        />
      </div>
      <aside class="side sys-side">
        <Section id="peek-system" level={2} title={sys.name} summary={ly !== null && ly > 0 ? `${ly.toFixed(1)} ly away` : "a look from the star map"}>
          <div class="sys-star muted small">
            <span class="sys-star-dot" style={{ background: SPECTRAL[sys.spectral].color }} />
            {!sys.charted && `${sys.catalog} · `}
            {SPECTRAL[sys.spectral].label} · class {sys.spectral}
          </div>
          <div class="small">
            {sys.home ? "One of the Intrepid's home stars." : sys.charted ? "Charted by the first scouts." : "Off the first scouts' charts."}{" "}
            {state.visitedSystems.includes(systemId) ? "You've been here." : "You haven't been here yet."}
          </div>
        </Section>
        <Section id="peek-bodies" title="Bodies" summary={`${scannedCount}/${detail.bodies.length} scanned`}>
          <BodyList
            detail={detail}
            time={state.time}
            shipPos={STAR_CENTER}
            nicknames={state.nicknames}
            scanned={state.scannedBodies}
            orbitingId={null}
            selectedId={selectedId}
            hoverId={hoverId}
            progress={progress}
            targets={targets}
            outposts={outpostsByBody}
            tiers={tiers}
            onSelect={(id) => setSelectedId(id === selectedId ? null : id)}
            onHover={setHoverId}
          />
          <p class="muted small">Distances are from the star. Landing marks (▼) count only worlds you've scanned.</p>
        </Section>
        {selected && (
          <>
            <Section id="peek-world" level={2} title={selected.name} summary={KIND_LABEL[selected.kind]} revealKey={selected.id}>
              <BodyHeader body={selected} detail={detail} scanned={scanned} session={session} onClear={() => setSelectedId(null)} />
              {!scanned && <div class="sys-unscanned muted small">Unscanned: fly there and scan it to learn its environment and resources.</div>}
            </Section>
            <Exploration
              state={state}
              progress={progress.get(selected.id) ?? bodyProgress(state, selected)}
              contracts={targets.get(selected.id) ?? []}
              outposts={outpostsByBody.get(selected.id) ?? []}
            />
            {scanned && selected.regions > 0 && <KnownDeposits state={state} world={world} body={selected} selected={-1} onSelect={() => undefined} />}
            {scanned && <Environment body={selected} ratings={stats.ratings} state={state} />}
            {scanned && <ResourceSignatures body={selected} />}
          </>
        )}
      </aside>
    </>
  );
}
