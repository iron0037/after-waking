/**
 * Planet surface: a survey map over the whole world (one continuous hex map in planet-wide coordinates, drawn
 * region by region as the camera follows the rover), and the prospect → drill → haul loop.
 */
import { pickCreatureCall } from "../audio/creatures";
import { ambienceFor } from "../audio/ambience";
import { audio } from "../audio/engine";
import { useEffect, useRef, useState } from "preact/hooks";
import { COMMODITIES } from "../../data/commodities";
import { CREATURES_BY_ID } from "../../data/creatures";
import {
  mountainBlocker,
  estimateWork,
  xpLine,
  type SiteKey,
  compendiumKey,
  visibleCreatures,
  creatureByKey,
  isHunter,
  type LiveCreature,
  type FightReport,
  regionsWithFinds,
  deliveryShortfalls,
  activeRegion,
  autoExplore,
  autoExploreBlockers,
  autoWorkVehicleBlocker,
  boardBoat,
  canEnter,
  cargoTonnes,
  collectSample,
  currentRegion,
  deployRover,
  dirBetween,
  DIR_ANGLE,
  disk,
  DRILL_ENERGY_PER_HOUR,
  DRILL_SETUP_ENERGY,
  DRILL_SETUP_MINUTES,
  drill,
  drillRate,
  emptyKnowledge,
  exploredFraction,
  formatDate,
  formatDuration,
  formatPressure,
  hexInfo,
  lastKnownPrice,
  hasBoat,
  hexDistance,
  hexToPixel,
  HOP_MINUTES,
  hopFuel,
  hopFuelTo,
  HOUR,
  KEY_TO_DIR,
  KIND_LABEL,
  launch,
  launchBoat,
  launchBoatBlockers,
  mapPixelSize,
  moveRoverTo,
  safeRangeOn,
  knownOutposts,
  setSafeRange,
  strandingBlocker,
  neighbors,
  isExplored,
  normalizeKnowledge,
  PROSPECT_ENERGY,
  PROSPECT_MINUTES,
  prospect,
  putRoverAshore,
  RECALL_FUEL,
  recallRover,
  rechargeRover,
  REGION_SIZE,
  regionKey,
  relocateShip,
  remainingTonnes,
  roverChargePerHour,
  roverMobility,
  siteOnWater,
  siteReach,
  hasSamplesAboard,
  specimenRoomBlocker,
  captureBlockers,
  captureCreature,
  captureOdds,
  collectCreature,
  currentOutpost,
  alienOutpostHere,
  alienPlace,
  speciesOf,
  HOARD_VALUE,
  hoardBlockers,
  hoardHere,
  hoardRegionHere,
  relicSitesHere,
  relicHere,
  digBlockers,
  digRelic,
  DIG_HOURS,
  hoardSpot,
  hasLead,
  trailPlaces,
  raiseHoard,
  outpostOnHex,
  outpostTitle,
  roverSpecimenSlots,
  routeEnergyMult,
  hasPerk,
  effectiveStats,
  orbitalSensorTier,
  prospectRange,
  SAMPLE_ENERGY,
  SAMPLE_MINUTES,
  sensorRadius,
  surfaceBurnFuel,
  sensorSweep,
  detectsDeposit,
  detectsFlora,
  shipSpecimenSlots,
  shipTile,
  SHIFT_FACTOR,
  specimenCount,
  contractSpecimens,
  step,
  stowRover,
  fetchBoatBlocker,
  unloadingText,
  surfaceDeposit,
  surfaceFlora,
  Terrain,
  TERRAIN_INFO,
  terrainName,
  type BodySurface,
  type Deposit,
  type FloraSite,
  type GameState,
  type HexDir,
  type HexInfo,
  type Location,
  type PathStep,
  type RegionKnowledge,
  type RoverState,
  type SurfaceDeposit,
  type SurfaceFlora,
  type Vec2,
  type World,
  type Vehicle,
  vehicleCargoT,
  vehicleEnergyMax,
  vehicleHome,
  vehicleMinutesMult,
  vehicleMismatch,
  vehicleMobility,
  vehicleOf,
  workDeposit,
  specimenResearchUses,
} from "../../sim";
import { cargoList, pct, tonnes } from "../format";
import { UI } from "../palette";
import { useSession, type GameSession } from "../session";
import { useArchiveTopic } from "../ArchivePanel";
import { RescuePanel } from "../Rescue";
import { OutlawRescue } from "../Piracy";
import { CreatureGlyph, floraRarity, LeafMark, RARITY_LABEL, RarityLegend } from "../rarity";
import { terrainHex, terrainSwatch } from "./surface/terrainTextures";
import { worldPalette } from "../worldPalette";
import { Canvas } from "../Canvas";
import {
  cameraLayout,
  drawBase,
  drawBlockedTile,
  drawBoat,
  drawDeposits,
  drawEnergyBar,
  drawFlora,
  drawUnknowns,
  type UnknownMark,
  drawHoverTile,
  drawPreparing,
  drawRegionBorders,
  drawRoute,
  drawRover,
  drawSensorRange,
  drawSelectedHex,
  drawShip,
  drawShipBeacon,
  drawShoreTargets,
  drawTooltip,
  drawCreatures,
  type CreatureMark,
  drawOutpost,
  TEMPERAMENT_COLOR,
  fitSize,
  tileAt,
  tileCenter,
  viewCenter,
  visibleRegions,
  drawTreasure,
  type DepositMark,
  type EnergyPreview,
  type FloraMark,
  type Layout,
  type Reveal,
  type TipLine,
} from "./surface/mapDraw";
import { affordablePrefix, energyHome, evaluate, planPath, type Mover, type RoutePlan } from "./surface/routing";
import { Section } from "../Section";
import { ActionRail } from "../ActionRail";
import { OutpostIcon } from "../OutpostIcon";
import { CreaturePanel } from "./surface/CreaturePanel";
import { OutpostPanel } from "./surface/OutpostPanel";
import { CompIcon, useSpriteIndex } from "../compendiumSprites";
import { FLORA_BY_NAME } from "../../data/catalog";
import { terrainCache, type RegionImage } from "./surface/terrainImage";
import "./surface.css";

type SurfaceLoc = Extract<Location, { kind: "surface" }>;

/** Milliseconds of animation per tile driven. */
const STEP_MS = 70;

interface Anim {
  pts: Vec2[];
  /** Cumulative energy spent on arrival at each point in `pts`. */
  cum: number[];
  t0: number;
}

/** Degrees per second the rover sprite turns at. */
const TURN_DEG_PER_S = 900;
/** Below this share of full charge, a rover that pulls up beside the ship is offered a recharge. */
const RECHARGE_HINT_BELOW = 0.6;

/** Zoom limits, as multiples of the hex size at which one region fills the view. */
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 4;
const ZOOM_STEP = 1.6;
/** Smallest hex ever drawn, px. */
const MIN_HEX_PX = 2.5;
/** Time constant (ms) of the camera easing toward the rover while following. */
const FOLLOW_MS = 90;
/** While not following, a drive that takes the rover this close to the view's edge (px) re-centers the camera. */
const EDGE_PX = 48;

/** Compass heading (0 = north, clockwise) of a single hex step; null if the tiles aren't adjacent. */
function headingOf(from: Vec2, to: Vec2): number | null {
  const dir = dirBetween(from, to);
  // DIR_ANGLE is 0 = east, clockwise; the sprite's nose points north.
  return dir ? (DIR_ANGLE[dir] + 90) % 360 : null;
}

interface Hover {
  tile: Vec2;
  px: number;
  py: number;
}

/**
 * The map camera. `center` is in unit hex-pixel space (hexToPixel(x, y, 1)); `zoom` multiplies the size at
 * which one region fills the view. While `follow` is on, the center eases toward the rover (or the ship).
 */
interface Camera {
  center: Vec2;
  zoom: number;
  follow: boolean;
  /** False until the first frame has placed the camera. */
  placed: boolean;
  /**
   * The hex size at which one region fills the view, taken when the camera is placed or reset and then held. A
   * resize (the Archive strip appearing, a window drag) keeps the map's scale instead of refitting; 0 = refit next frame.
   */
  fit: number;
}

/** Keyboard driving, one hex per press: Q/E/A/D/Z/C (nw/ne/w/e/sw/se), plus Left/Right arrows for w/e. */
const KEY_DIRS: Record<string, HexDir> = { ...KEY_TO_DIR, arrowleft: "w", arrowright: "e" };

/** Stand-in knowledge for regions the crew hasn't been to (never mutated). */
const NO_KNOWLEDGE: RegionKnowledge = emptyKnowledge();

/** What the crew knows about a region, without creating an entry in the save for regions never visited. */
function peekKnowledge(state: GameState, bodyId: string, region: number): RegionKnowledge | null {
  const k = state.regions[regionKey(bodyId, region)];
  return k ? normalizeKnowledge(k) : null;
}

/** Hex-pixel position of a tile at unit hex size (the camera's coordinate space). */
function unitPos(t: Vec2): Vec2 {
  return hexToPixel(t.x, t.y, 1);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function SurfaceView({ session }: { session: GameSession }) {
  useSession(session);
  const loc = session.state.location;
  if (loc.kind !== "surface") return <div class="full panel muted">Not on a surface.</div>;
  return <Surface session={session} loc={loc} />;
}

function depositStatus(know: RegionKnowledge, d: Deposit): "depleted" | "prospected" | "new" {
  if (remainingTonnes(know, d) <= 0.05) return "depleted";
  return know.prospected.includes(d.id) ? "prospected" : "new";
}

function floraStatus(know: RegionKnowledge, f: FloraSite): "sampled" | "unsampled" {
  return know.floraSampled.includes(f.id) ? "sampled" : "unsampled";
}

/** Why the crew can't work this deposit right now (empty when they can). `know` is the deposit's own region's. */
function workBlockers(state: GameState, world: World, know: RegionKnowledge, dep: Deposit): string[] {
  const stats = effectiveStats(state);
  const out: string[] = [];
  if (!know.discovered.includes(dep.id)) out.push("This deposit hasn't been discovered yet.");
  else if (depositStatus(know, dep) === "depleted") out.push("This deposit is worked out.");
  else if (dep.depthM > stats.drillMaxDepthM) {
    out.push(`The seam is ${dep.depthM} m down and the drill only reaches ${stats.drillMaxDepthM} m. A better drill would get it.`);
  }
  const peak = out.length === 0 && state.location.kind === "surface" ? mountainBlocker(state, world, state.location.bodyId, dep) : null;
  if (peak) out.push(peak);
  if (out.length === 0 && stats.cargoCapacityT - cargoTonnes(state.ship.cargo) <= 0.5) out.push("The ship's hold is full.");
  // Seabed seams need the boat, land seams the rover (and the other one stowed).
  const vehicle = out.length === 0 ? autoWorkVehicleBlocker(state, world, dep) : null;
  if (vehicle) out.push(vehicle);
  return out;
}

/** Rows the side lists show before sampled or worked-out sites need a "show more" (untapped ones always show). */
const LIST_ROOM = 40;

/** Discovered deposits in `regions`, each with its region's knowledge. */
function knownDeposits(state: GameState, surface: BodySurface, bodyId: string, regions: readonly number[]): DepositMark[] {
  const out: DepositMark[] = [];
  for (const r of regions) {
    const know = peekKnowledge(state, bodyId, r);
    if (!know || know.discovered.length === 0) continue;
    for (const d of surface.deposits(r)) if (know.discovered.includes(d.id)) out.push({ d, know });
  }
  return out;
}

/** Spotted flora sites in `regions`, each with its region's knowledge. */
function knownFlora(state: GameState, surface: BodySurface, bodyId: string, regions: readonly number[]): FloraMark[] {
  const out: FloraMark[] = [];
  for (const r of regions) {
    const know = peekKnowledge(state, bodyId, r);
    if (!know || know.floraFound.length === 0) continue;
    for (const f of surface.flora(r)) if (know.floraFound.includes(f.id)) out.push({ f, know });
  }
  return out;
}

/** Sites the sensors flagged but haven't identified yet, in `regions`. */
function sensedSites(state: GameState, surface: BodySurface, bodyId: string, regions: readonly number[]): (UnknownMark & { key: string })[] {
  const out: (UnknownMark & { key: string })[] = [];
  for (const r of regions) {
    const know = peekKnowledge(state, bodyId, r);
    if (!know) continue;
    if (know.sensed?.length) {
      for (const d of surface.deposits(r)) if (know.sensed.includes(d.id) && !know.discovered.includes(d.id)) out.push({ x: d.x, y: d.y, kind: "deposit", key: d.key });
    }
    if (know.floraSensed?.length) {
      for (const f of surface.flora(r)) if (know.floraSensed.includes(f.id) && !know.floraFound.includes(f.id)) out.push({ x: f.x, y: f.y, kind: "flora", key: f.key });
    }
  }
  return out;
}

/** A region and its (up to eight) neighbors on the surface grid. */
function regionAndNeighbors(surface: BodySurface, region: number): number[] {
  const o = surface.origin(region);
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const r = surface.regionAt(o.x + dx * REGION_SIZE, o.y + dy * REGION_SIZE);
      if (r !== null) out.push(r);
    }
  }
  return out;
}

function Surface({ session, loc }: { session: GameSession; loc: SurfaceLoc }) {
  const { state, world } = session;
  const { body } = world.body(loc.bodyId);
  // The world's weather under everything (AW-285).
  useEffect(() => {
    const beds = ambienceFor(body).map((id) => audio.ambience(id));
    return () => beds.forEach((b) => b.stop());
  }, [body.id]);
  const surface = world.surface(loc.bodyId);
  const active = activeRegion(state, world);
  const activeKnow = peekKnowledge(state, loc.bodyId, active);
  const stats = effectiveStats(state);
  // The vehicle being driven: the rover, or (AW-17) the survey boat. `loc.parkedBoat` waits offshore while the
  // rover is ashore; `loc.roverAboard` rides the boat's deck.
  const rover = loc.rover;
  const vehicle: Vehicle | null = rover ? vehicleOf(rover) : null;
  const isBoat = vehicle === "boat";
  const noun = isBoat ? "boat" : "rover";
  const parkedBoat = loc.parkedBoat ?? null;
  const roverAboard = loc.roverAboard ?? null;
  const energyMax = vehicle ? vehicleEnergyMax(state, vehicle) : stats.roverEnergy;
  const cargoMax = vehicle ? vehicleCargoT(state, vehicle) : stats.roverCargoT;
  const busy = session.busy;
  const mover: Mover = { mobility: vehicleMobility(state, world), energyMult: routeEnergyMult(state), minutesMult: vehicleMinutesMult(state) };
  const canClimb = mover.mobility.canClimb;

  const [selectedKey, setSelectedKeyRaw] = useState<string | null>(null);
  const [floraKey, setFloraKeyRaw] = useState<string | null>(null);
  // A creature the player clicked (AW-216).
  const [creatureKey, setCreatureKeyRaw] = useState<string | null>(null);
  // A plain hex the player clicked (no site on it): the Selected Hex card.
  const [hexSel, setHexSelRaw] = useState<Vec2 | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selectedKey || floraKey || creatureKey || hexSel) detailRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedKey, floraKey, creatureKey, hexSel]);
  // Lists: deposits by distance (default) or commodity name; worked-out and sampled sites always sink to the bottom.
  const [depSort, setDepSort] = useState<"dist" | "name">("dist");
  // Flora and creatures sort the same way (AW-250).
  const [floraSort, setFloraSort] = useState<"dist" | "name">("dist");
  const [creatureSort, setCreatureSort] = useState<"dist" | "name">("dist");
  // "Show more" for the sampled / worked-out rows past the room the lists keep for them.
  const [showAllDone, setShowAllDone] = useState(false);
  // One selection at a time: a deposit, a flora site, or a bare hex.
  const setSelectedKey = (key: string | null): void => {
    setSelectedKeyRaw(key);
    if (key !== null) {
      setFloraKeyRaw(null);
      setHexSelRaw(null);
      setCreatureKeyRaw(null);
    }
  };
  const setFloraKey = (key: string | null): void => {
    setFloraKeyRaw(key);
    if (key !== null) {
      setSelectedKeyRaw(null);
      setHexSelRaw(null);
      setCreatureKeyRaw(null);
    }
  };
  const setHexSel = (t: Vec2 | null): void => {
    setHexSelRaw(t);
    if (t) {
      setSelectedKeyRaw(null);
      setFloraKeyRaw(null);
      setCreatureKeyRaw(null);
    }
  };
  const setCreatureKey = (key: string | null): void => {
    setCreatureKeyRaw(key);
    if (key !== null) {
      setSelectedKeyRaw(null);
      setFloraKeyRaw(null);
      setHexSelRaw(null);
    }
  };
  // Creature attempts are settled at once (AW-225); the newest one's result is announced once.
  const playedFightRef = useRef<number>(state.lastFight?.id ?? 0);
  const animRef = useRef<Anim | null>(null);
  const hoverRef = useRef<Hover | null>(null);
  const layoutRef = useRef<Layout | null>(null);
  const facingRef = useRef(1);
  const headingRef = useRef({ cur: 0, target: 0, lastT: 0 });
  const routeRef = useRef<{ key: string; plan: RoutePlan | null }>({ key: "", plan: null });
  // Tiles swept so far on the current drive (planet-wide), grown incrementally as the rover passes points,
  // plus the regions they fall in and the sites the sweep has picked up ahead of the sim.
  const revealRef = useRef<{
    anim: Anim;
    n: number;
    seen: Set<number>;
    tiles: Vec2[];
    regions: Set<number>;
    deposits: Set<string>;
    flora: Set<string>;
  } | null>(null);
  const aliveRef = useRef(true);
  const camRef = useRef<Camera>({ center: { x: 0, y: 0 }, zoom: 1, follow: true, placed: false, fit: 0 });
  const [following, setFollowingState] = useState(true);
  const wrapRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ sx: number; sy: number; lx: number; ly: number; moved: boolean } | null>(null);
  const stopDragRef = useRef<(() => void) | null>(null);
  // "Move ship" targeting mode (only while the rover is stowed).
  const [moveMode, setMoveMode] = useState(false);
  // "Put rover ashore" targeting mode (boat out with the rover aboard): pick a shore hex beside the boat.
  const [ashoreMode, setAshoreModeRaw] = useState(false);
  const setAshoreMode = (on: boolean): void => {
    setAshoreModeRaw(on);
    if (on) setMoveMode(false);
  };
  // Offer a recharge after a drive ends beside the ship with low cells.
  const [rechargeHint, setRechargeHint] = useState(false);
  const keyRef = useRef<(ev: KeyboardEvent) => void>(() => {});

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      stopDragRef.current?.();
      if (animRef.current) {
        animRef.current = null;
        session.setBusy(false);
      }
    };
  }, [session]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => keyRef.current(ev);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const exploredPct = Math.round(exploredFraction(activeKnow ?? undefined) * 100);

  const ship = shipTile(state, world);
  const home = rover ?? ship;
  // Boat out with the rover on deck: the land hexes beside the boat where it can be put ashore.
  const ashoreOn = ashoreMode && isBoat && roverAboard !== null;
  const shoreTargets: Vec2[] =
    isBoat && roverAboard && rover ? neighbors(rover.x, rover.y).filter((n) => canEnter(surface, n.x, n.y, roverMobility(state))) : [];
  // The side panel lists everything found anywhere on this world (playtest 14), untapped first.
  const foundRegions = regionsWithFinds(state, loc.bodyId);
  const discovered = knownDeposits(state, surface, loc.bodyId, foundRegions);
  const floraFound = knownFlora(state, surface, loc.bodyId, foundRegions);
  // The Archive explains these where they show: the dashed sensor ring and drive controls (rover out), and a seam below the drill.
  useArchiveTopic(session, "sensor-ring", rover !== null);
  useArchiveTopic(session, "rover", rover !== null);
  useArchiveTopic(session, "drill-depth", discovered.some(({ d }) => d.depthM > stats.drillMaxDepthM));
  const selectedFound = selectedKey ? surfaceDeposit(state, world, selectedKey) : null;
  const selected: DepositMark | null = selectedFound ? { d: selectedFound.deposit, know: selectedFound.know } : null;
  const floraFoundSel = floraKey ? surfaceFlora(state, world, floraKey) : null;
  const selectedFlora: FloraMark | null = floraFoundSel ? { f: floraFoundSel.site, know: floraFoundSel.know } : null;
  const hexData: HexInfo | null = hexSel ? hexInfo(state, world, hexSel.x, hexSel.y) : null;
  const creatures = visibleCreatures(state, world);
  // Now and then a creature near the rover (or the ship) calls out (AW-31): nearer is louder, panned to its side.
  const callRef = useRef({ creatures, listener: (loc.rover ?? loc.ship ?? null) as Vec2 | null });
  callRef.current = { creatures, listener: loc.rover ?? loc.ship ?? null };
  useEffect(() => {
    const timer = window.setInterval(() => {
      const { creatures: cs, listener } = callRef.current;
      if (!listener || session.busy || Math.random() > 0.45) return;
      const pick = pickCreatureCall(cs, listener, hexDistance, Math.random);
      if (pick) audio.playFile(`./assets/sfx/${pick.call}.ogg`, "ambience", pick.gain, pick.pan);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [loc.bodyId]);
  const selectedCreature: LiveCreature | null = creatureKey ? creatureByKey(state, world, loc.bodyId, creatureKey) : null;
  const creatureAt = (t: Vec2): LiveCreature | undefined => creatures.find((c) => c.x === t.x && c.y === t.y);

  // A new attempt (the captain's, or a hunter that caught the rover mid-job): say how it went.
  const lastFight = state.lastFight;
  useEffect(() => {
    if (!lastFight || lastFight.id <= playedFightRef.current) return;
    playedFightRef.current = lastFight.id;
    if (lastFight.bodyId !== loc.bodyId) return;
    const bad = lastFight.outcome === "disabled" || lastFight.outcome === "broke off" || lastFight.outcome === "escaped";
    session.notify(lastFight.text, bad ? "error" : "info");
  }, [lastFight?.id]);

  /** The known deposit on a tile, if any (looked up in that tile's region). */
  const depositAt = (t: Vec2): DepositMark | undefined => {
    const r = surface.regionAt(t.x, t.y);
    if (r === null) return undefined;
    return knownDeposits(state, surface, loc.bodyId, [r]).find(({ d }) => d.x === t.x && d.y === t.y);
  };
  const floraAt = (t: Vec2): FloraMark | undefined => {
    const r = surface.regionAt(t.x, t.y);
    if (r === null) return undefined;
    return knownFlora(state, surface, loc.bodyId, [r]).find(({ f }) => f.x === t.x && f.y === t.y);
  };
  // A bare hex picked in the fog can turn out to hold ore or a plant once the sensors sweep it (the rover driving
  // there, say): the selection becomes that site, so its panel shows what's there (AW-296).
  const revealedDep = hexSel ? depositAt(hexSel) : undefined;
  const revealedFlora = hexSel && !revealedDep ? floraAt(hexSel) : undefined;
  useEffect(() => {
    if (revealedDep) setSelectedKey(revealedDep.d.key);
    else if (revealedFlora) setFloraKey(revealedFlora.f.key);
  }, [revealedDep?.d.key, revealedFlora?.f.key]);

  // Where the vehicle heads to go home: the boat to the water beside the ship, a rover to its moored boat's shore.
  const homeSpot = vehicleHome(state, world);
  const homeName = !isBoat && parkedBoat ? "the boat" : "the ship";
  const homeEnergy = rover ? energyHome(surface, rover, homeSpot, mover) : null;
  const stranded = rover !== null && (homeEnergy === null || homeEnergy > rover.energy);

  // --- camera ----------------------------------------------------------------------------

  const setFollowing = (on: boolean): void => {
    camRef.current.follow = on;
    setFollowingState(on);
  };

  /** Zoom by `factor`; about the cursor at (px, py) when free, about the rover while following. */
  const zoomBy = (factor: number, px?: number, py?: number): void => {
    const cam = camRef.current;
    const L = layoutRef.current;
    const zoom = clamp(cam.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (L && !cam.follow && px !== undefined && py !== undefined) {
      // Keep the point under the cursor where it is.
      const size = Math.max(MIN_HEX_PX, (cam.fit || fitSize(L.w, L.h)) * zoom);
      const p = { x: (px - L.ox) / L.size, y: (py - L.oy) / L.size };
      const c = viewCenter(L.w, L.h);
      cam.center = { x: p.x - (px - c.x) / size, y: p.y - (py - c.y) / size };
    }
    cam.zoom = zoom;
  };

  /** Pan the map to a tile and stop following the rover (a list click: "show me where it is"). */
  const centreOn = (t: Vec2): void => {
    camRef.current.center = unitPos(t);
    if (camRef.current.follow) setFollowing(false);
  };

  const resetView = (): void => {
    camRef.current.zoom = 1;
    camRef.current.fit = 0; // refit to the view as it is now
    setFollowing(true);
  };

  // Left or middle button drag pans; a press that barely moves is still a click.
  const onMouseDown = (ev: MouseEvent): void => {
    if ((ev.button !== 0 && ev.button !== 1) || !(ev.target instanceof HTMLCanvasElement)) return;
    if (ev.button === 1) ev.preventDefault(); // no browser autoscroll
    const d = { sx: ev.clientX, sy: ev.clientY, lx: ev.clientX, ly: ev.clientY, moved: false };
    dragRef.current = d;
    const move = (e: MouseEvent): void => {
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
      if (!d.moved) {
        wrapRef.current?.classList.add("dragging");
        hoverRef.current = null;
        if (camRef.current.follow) setFollowing(false);
      }
      d.moved = true;
      const cam = camRef.current;
      const size = layoutRef.current?.size ?? 1;
      cam.center = { x: cam.center.x - (e.clientX - d.lx) / size, y: cam.center.y - (e.clientY - d.ly) / size };
      d.lx = e.clientX;
      d.ly = e.clientY;
    };
    const stop = (): void => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      wrapRef.current?.classList.remove("dragging");
      stopDragRef.current = null;
    };
    const up = (): void => {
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

  // --- driving ---------------------------------------------------------------------------

  const drive = async (path: PathStep[], quiet = false): Promise<boolean> => {
    if (!rover || session.busy || path.length === 0) return false;
    // Safe range (AW-237): refuse the whole trip up front rather than drive part of it.
    const end = path[path.length - 1] as Vec2;
    const unsafe = strandingBlocker(session.state, session.world, end.x, end.y);
    if (unsafe) {
      session.notify(unsafe, "error");
      return false;
    }
    const steps = affordablePrefix(path, rover.energy);
    if (steps.length === 0) {
      session.notify(`${isBoat ? "Boat" : "Rover"} energy is too low to move.`, "error");
      return false;
    }
    const startedNearShip = hexDistance(rover, ship) <= 1;
    const pts: Vec2[] = [{ x: rover.x, y: rover.y }, ...steps];
    const cum = [0];
    for (const step of steps) cum.push((cum[cum.length - 1] as number) + step.energy);
    animRef.current = { pts, cum, t0: performance.now() };
    hoverRef.current = null;
    setRechargeHint(false);
    session.setBusy(true);
    // The motor runs for the drive (AW-281).
    const motor = audio.loop(isBoat ? "boat" : "rover");
    await new Promise<void>((resolve) => setTimeout(resolve, steps.length * STEP_MS + 40));
    motor.stop();
    if (!aliveRef.current) return false;
    animRef.current = null;
    const last = pts[pts.length - 1] as Vec2;
    // The drive is already animated, so no time-lapse clock on top of it.
    let result: ReturnType<typeof moveRoverTo>;
    try {
      result = session.act((s, w) => moveRoverTo(s, w, last.x, last.y), { timelapse: false });
    } finally {
      session.setBusy(false);
    }
    if (!result.ok) return false;
    const cut = result.value.stopped !== null || steps.length < path.length;
    if (cut) {
      // A creature fight can end a drive early (AW-216); otherwise it's the cells.
      const stop = result.value.stopped;
      const why = stop && !stop.toLowerCase().includes("energy too low") ? stop : `${isBoat ? "Boat" : "Rover"} energy ran out before it reached the target.`;
      session.notify(why, "error");
      return false;
    }
    const now = session.state.location;
    if (!quiet && !startedNearShip && now.kind === "surface" && now.rover) {
      if (hexDistance(now.rover, ship) <= 1 && now.rover.energy < energyMax * RECHARGE_HINT_BELOW) setRechargeHint(true);
    }
    return true;
  };

  /** True when the rover is already at the site: on its tile, or beside it if the tile can't be entered. */
  const atSite = (site: Vec2): boolean =>
    rover !== null &&
    ((rover.x === site.x && rover.y === site.y) || (!canEnter(surface, site.x, site.y, mover.mobility) && hexDistance(rover, site) <= 1));

  /**
   * Drive to a tile. With `approach` (deposits and plants) the rover goes onto the site itself, even when
   * it is already beside it; it settles for the nearest open neighbor only if the site can't be entered.
   * Resolves true once the rover is there.
   */
  const driveTo = async (target: Vec2, approach: boolean, quiet = false): Promise<boolean> => {
    if (!rover || session.busy) return false;
    if (rover.x === target.x && rover.y === target.y) return true;
    if (approach && atSite(target)) return true;
    const path = planPath(surface, rover, target, mover, approach);
    if (!path) {
      session.notify(isBoat ? "No open water route there." : "No route there for this rover.", "error");
      return false;
    }
    return drive(path, quiet);
  };

  // --- ship hop --------------------------------------------------------------------------

  const hopBase = hopFuel(state, world);
  const burnFuel = surfaceBurnFuel(state, body);
  const hopBlocker = (tile: Vec2): string | null => {
    if (!canEnter(surface, tile.x, tile.y, false)) return "The ship needs open, level ground to set down.";
    if (tile.x === ship.x && tile.y === ship.y) return "The ship is already there.";
    const fuel = hopFuelTo(state, world, tile.x, tile.y);
    if (fuel > state.ship.fuel) return `That hop needs ${fuel.toFixed(1)} fuel.`;
    return null;
  };

  // --- map -------------------------------------------------------------------------------

  /** Why the vehicle that's out can't work the site on this tile (sea life from the rover, a shore seam from the boat), or null. */
  const siteMismatch = (tile: Vec2): string | null => {
    const dep = depositAt(tile);
    const flora = floraAt(tile);
    if (!rover || (!dep && !flora)) return null;
    return vehicleMismatch(vehicle, siteOnWater(world, loc.bodyId, tile), dep ? "deposit" : "plants");
  };

  const hoverPlan = (tile: Vec2): RoutePlan | null => {
    if (!rover || siteMismatch(tile)) return null;
    const key = `${vehicle},${rover.x},${rover.y},${tile.x},${tile.y},${rover.energy},${homeSpot.x},${homeSpot.y}`;
    if (routeRef.current.key === key) return routeRef.current.plan;
    const site = depositAt(tile) !== undefined || floraAt(tile) !== undefined;
    const inRange = site ? atSite(tile) : rover.x === tile.x && rover.y === tile.y;
    const path = inRange ? null : planPath(surface, rover, tile, mover, site);
    const plan = path && path.length > 0 ? evaluate(surface, path, rover, homeSpot, mover) : null;
    routeRef.current = { key, plan };
    return plan;
  };

  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number): void => {
    const anim = animRef.current;
    const hd = headingRef.current;
    const cam = camRef.current;

    // Where the rover is (unit hex-pixel space): mid-drive it slides between hex centers along the path.
    let tile: Vec2 | null = rover ? { x: rover.x, y: rover.y } : null;
    let roverUnit: Vec2 | null = tile ? unitPos(tile) : null;
    let spent = 0;
    if (anim) {
      const p = Math.min(anim.pts.length - 1, Math.max(0, (t - anim.t0) / STEP_MS));
      const i = Math.floor(p);
      const f = p - i;
      const a = anim.pts[i] as Vec2;
      const b = anim.pts[Math.min(anim.pts.length - 1, i + 1)] as Vec2;
      const ua = unitPos(a);
      const ub = unitPos(b);
      if (Math.abs(ub.x - ua.x) > 0.001) facingRef.current = ub.x > ua.x ? 1 : -1;
      const heading = headingOf(a, b);
      if (heading !== null) hd.target = heading;
      const e0 = anim.cum[i] ?? 0;
      spent = e0 + ((anim.cum[Math.min(anim.cum.length - 1, i + 1)] ?? e0) - e0) * f;
      roverUnit = { x: ua.x + (ub.x - ua.x) * f, y: ua.y + (ub.y - ua.y) * f };
      tile = f < 0.5 ? a : b;
    }

    // Turn the (top-down) sprite smoothly toward the direction of travel.
    const dt = hd.lastT > 0 ? Math.min(100, Math.max(0, t - hd.lastT)) : 0;
    hd.lastT = t;
    const diff = ((hd.target - hd.cur + 540) % 360) - 180;
    const turn = (TURN_DEG_PER_S * dt) / 1000;
    hd.cur = Math.abs(diff) <= turn ? hd.target : (hd.cur + Math.sign(diff) * turn + 360) % 360;

    // Camera: ease toward the rover (or the ship) while following; stay on the planet either way.
    const target = roverUnit ?? unitPos(ship);
    if (!cam.placed) {
      cam.center = { ...target };
      cam.placed = true;
    } else if (cam.follow) {
      const ease = dt > 0 ? 1 - Math.exp(-dt / FOLLOW_MS) : 1;
      cam.center = { x: cam.center.x + (target.x - cam.center.x) * ease, y: cam.center.y + (target.y - cam.center.y) * ease };
    }
    const extent = mapPixelSize(surface.width, surface.height, 1);
    cam.center = { x: clamp(cam.center.x, 0, extent.w), y: clamp(cam.center.y, 0, extent.h) };
    if (cam.fit === 0 && w > 10 && h > 10) cam.fit = fitSize(w, h);
    const size = Math.max(MIN_HEX_PX, (cam.fit || fitSize(w, h)) * cam.zoom);
    const L = cameraLayout(w, h, surface.width, surface.height, size, cam.center);
    layoutRef.current = L;
    const pos: Vec2 | null = roverUnit ? { x: L.ox + roverUnit.x * size, y: L.oy + roverUnit.y * size } : null;
    // A free camera picks the rover back up if a drive carries it toward the edge of the view.
    if (anim && !cam.follow && pos && (pos.x < EDGE_PX || pos.y < EDGE_PX || pos.x > w - EDGE_PX || pos.y > h - EDGE_PX - 42)) {
      setFollowing(true);
    }

    // Terrain: each region in view, fogged where the sensors haven't swept (fog comes from each region's knowledge).
    const regions = visibleRegions(L, surface.layout);
    const cache = terrainCache(surface, worldPalette(body), { seed: state.seed, gen: state.worldGen ?? 1 });
    cache.beginFrame(1, L.k * (window.devicePixelRatio || 1));
    const knowMemo = new Map<number, RegionKnowledge | null>();
    const know = (r: number): RegionKnowledge | null => {
      if (!knowMemo.has(r)) knowMemo.set(r, peekKnowledge(state, loc.bodyId, r));
      return knowMemo.get(r) ?? null;
    };
    const sigMemo = new Map<number, string>();
    const sigOf = (r: number): string => {
      let s = sigMemo.get(r);
      if (s === undefined) {
        s = know(r)?.explored.join(",") ?? "";
        sigMemo.set(r, s);
      }
      return s;
    };
    const explored = (gx: number, gy: number): boolean => {
      const l = surface.toLocal(gx, gy);
      const k = l ? know(l.region) : null;
      return l !== null && k !== null && isExplored(k, l.x, l.y);
    };
    const painted: RegionImage[] = [];
    // The active region first, so it is never the one left waiting for the build budget.
    const order = [...regions].sort((a, b) => (a.region === active ? -1 : b.region === active ? 1 : 0));
    for (const r of order) {
      // Each image borrows a tile of fog from its neighbors, so their sweeps are part of its signature.
      const sig = regionAndNeighbors(surface, r.region)
        .map((n) => `${n}:${sigOf(n)}`)
        .join("|");
      const img = cache.painted(r.region, sig, explored, r.region === active);
      if (img) painted.push(img);
    }

    // Mid-drive, the sensors sweep ahead of the sim: paint tiles in (and show finds) as the rover passes.
    // The sim's own sweep rules, so the preview never shows a site the sensors won't actually find.
    const sensors = sensorSweep(state, loc.bodyId);
    const sweep = sensors.radius;
    const depositSweep = sensors.depositRange;
    const floraSweep = sensors.floraRange;
    let reveal: Reveal | null = null;
    let rc = revealRef.current;
    if (anim) {
      const n = Math.min(anim.pts.length - 1, Math.max(0, Math.round((t - anim.t0) / STEP_MS))) + 1;
      if (!rc || rc.anim !== anim) {
        rc = revealRef.current = { anim, n: 0, seen: new Set(), tiles: [], regions: new Set(), deposits: new Set(), flora: new Set() };
      }
      for (; rc.n < n; rc.n++) {
        const p = anim.pts[rc.n] as Vec2;
        for (const tile of disk(p, sweep)) {
          const region = surface.regionAt(tile.x, tile.y);
          if (region === null) continue;
          const i = tile.y * surface.width + tile.x;
          if (rc.seen.has(i)) continue;
          rc.seen.add(i);
          rc.tiles.push(tile);
          rc.regions.add(region);
        }
        for (const r of surface.regionsNear(p, Math.max(sweep, depositSweep, floraSweep))) {
          const k = know(r) ?? NO_KNOWLEDGE;
          for (const d of surface.deposits(r)) if (!k.discovered.includes(d.id) && detectsDeposit(sensors, p, d)) rc.deposits.add(d.key);
          for (const f of surface.flora(r)) if (!k.floraFound.includes(f.id) && detectsFlora(sensors, p, f)) rc.flora.add(f.key);
        }
      }
      const terrain: RegionImage[] = [];
      for (const r of rc.regions) {
        const img = cache.terrain(r, true);
        if (img) terrain.push(img);
      }
      reveal = { terrain, tiles: rc.tiles };
    } else {
      revealRef.current = rc = null;
    }
    drawBase(ctx, L, painted, regions, reveal);
    drawRegionBorders(ctx, L, regions, active);

    // Sites known in the regions in view, plus any the sweep has just picked up.
    const inView = regions.map((r) => r.region);
    const depMarks = knownDeposits(state, surface, loc.bodyId, inView);
    const floraMarks = knownFlora(state, surface, loc.bodyId, inView);
    if (rc) {
      for (const key of rc.deposits) {
        const d = surface.deposit(key);
        if (d) depMarks.push({ d, know: know(d.region) ?? NO_KNOWLEDGE });
      }
      for (const key of rc.flora) {
        const f = surface.floraSite(key);
        if (f) floraMarks.push({ f, know: know(f.region) ?? NO_KNOWLEDGE });
      }
    }

    if (hexSel && hexData) drawSelectedHex(ctx, L, hexSel);
    if (tile) drawSensorRange(ctx, L, tile, sweep);
    // The clans' outposts on this world (AW-23), beside their pads.
    for (const o of knownOutposts(state, session.world)) if (o.bodyId === loc.bodyId) drawOutpost(ctx, L, o.pad, o.clan);
    // The alien outpost (AW-279), once a survey has found it.
    const alien = alienPlace(session.world);
    if (alien && alien.bodyId === loc.bodyId && state.aliens?.regionKnown !== undefined) drawOutpost(ctx, L, alien.pad, alien.species);
    // Harrow's Reserve (AW-324): the spot her log marks, once the log is in hand.
    const reserve = hasLead(state, "log") && !state.ending && trailPlaces(session.world)?.hoard.bodyId === loc.bodyId ? hoardSpot(session.world) : null;
    if (reserve) drawTreasure(ctx, L, reserve, t);
    // The Velesh's lost places (AW-312): where a relic is buried, once a scan has shown it.
    for (const site of relicSitesHere(state, session.world)) drawTreasure(ctx, L, site.spot, t, "#7fe3d2");
    drawShipBeacon(ctx, L, ship, t);
    drawShip(ctx, L, ship, state.ship.hull ?? "freighter");
    // Flagged but unidentified: a "?" until the sensors get close (the sweep in progress identifies some).
    const unknowns = sensedSites(state, surface, loc.bodyId, inView).filter((u) => !rc || (!rc.deposits.has(u.key) && !rc.flora.has(u.key)));
    drawUnknowns(ctx, L, unknowns, t);
    for (const m of floraMarks) m.wet = siteOnWater(world, loc.bodyId, m.f);
    drawFlora(ctx, L, floraMarks, selectedFlora?.f.key ?? null, t);
    const peaks = new Set(depMarks.filter(({ d }) => mountainBlocker(state, session.world, loc.bodyId, d)).map(({ d }) => d.key));
    drawDeposits(ctx, L, depMarks, selected?.d.key ?? null, t, stats.drillMaxDepthM, peaks);
    const creatureMarks: CreatureMark[] = creatures.map((c) => ({ key: c.key, x: c.x, y: c.y, temperament: c.entry.temperament, rarity: c.entry.rarity, down: c.down, aquatic: !!c.entry.aquatic }));
    drawCreatures(ctx, L, creatureMarks, creatureKey, t);

    // hover: route preview and tooltip
    const hover = anim || dragRef.current?.moved ? null : hoverRef.current;
    const hopping = moveMode && !rover;
    let preview: EnergyPreview | null = null;
    if (hover && rover) {
      const plan = hoverPlan(hover.tile);
      if (plan) {
        preview = { cost: plan.energy, back: plan.back };
        const short = plan.energy > rover.energy;
        const strands = plan.back === null || plan.energy + plan.back > rover.energy;
        drawRoute(ctx, L, rover, plan.path, short || strands ? UI.danger : UI.good, null);
      }
    }
    if (anim) {
      const rest = anim.pts.slice(1).map((p) => ({ ...p, minutes: 0, energy: 0 }));
      drawRoute(ctx, L, anim.pts[0] as Vec2, rest, "rgba(95, 212, 255, 0.8)", null);
    }
    if (ashoreOn) drawShoreTargets(ctx, L, shoreTargets, hover?.tile ?? null, t);
    if (hover && hopping && hopBlocker(hover.tile) !== null && !isShipTile(hover.tile)) {
      drawBlockedTile(ctx, L, hover.tile);
    } else if (hover && hopping && !isShipTile(hover.tile)) {
      // Ghost ship where it would set down.
      ctx.globalAlpha = 0.55;
      drawShip(ctx, L, hover.tile, state.ship.hull ?? "freighter");
      ctx.globalAlpha = 1;
      drawHoverTile(ctx, L, hover.tile);
    } else if (hover) drawHoverTile(ctx, L, hover.tile);

    // The boat waiting offshore while the rover is ashore.
    if (parkedBoat) drawBoat(ctx, L, tileCenter(L, parkedBoat), t, 0, { moored: true });
    if (pos && tile && rover) {
      if (isBoat) {
        drawBoat(ctx, L, pos, t, hd.cur, { moving: anim !== null, roverAboard: roverAboard !== null });
        drawEnergyBar(ctx, L, pos, false, Math.max(0, rover.energy - spent), energyMax, preview);
      } else {
        const onPad = tile.x === ship.x && tile.y === ship.y;
        drawRover(ctx, L, pos, t, onPad, facingRef.current, hd.cur);
        drawEnergyBar(ctx, L, pos, onPad, Math.max(0, rover.energy - spent), energyMax, preview);
      }
    }

    if (hover) drawTooltip(ctx, w, h, hover.px, hover.py, hopping ? hopTooltip(hover.tile) : tooltipLines(hover.tile));

    // The region the ship is in is still being built: say so rather than showing a half-blank map.
    if (regions.some((r) => r.region === active) && !painted.some((img) => img.region === active)) drawPreparing(ctx, w, h);
  };

  const isShipTile = (tile: Vec2): boolean => tile.x === ship.x && tile.y === ship.y;

  /** Terrain name, with the region when it isn't the one the rover (or ship) is in. */
  const tileName = (tile: Vec2): string => {
    const name = terrainName(body, (surface.terrainAt(tile.x, tile.y) ?? Terrain.plain) as Terrain);
    const r = surface.regionAt(tile.x, tile.y);
    const where = r !== null && r !== active ? ` · region ${r + 1}` : "";
    return `${name}${isShipTile(tile) ? " · ship" : ""}${where}`;
  };

  const hopTooltip = (tile: Vec2): TipLine[] => {
    const lines: TipLine[] = [{ text: tileName(tile), color: UI.text }];
    const blocker = hopBlocker(tile);
    if (blocker === null) {
      lines.push({ text: `Hop: ${hopFuelTo(state, world, tile.x, tile.y).toFixed(1)} fuel · ${formatDuration(HOP_MINUTES)}`, color: UI.good });
    } else {
      lines.push({ text: blocker, color: UI.danger });
    }
    return lines;
  };

  const tooltipLines = (tile: Vec2): TipLine[] => {
    const lines: TipLine[] = [];
    const terrain = surface.terrainAt(tile.x, tile.y);
    if (terrain === null) return lines;
    const info = TERRAIN_INFO[terrain];
    const needsClimber = info.passable === "climb" && !canClimb;
    lines.push({ text: tileName(tile), color: UI.text });
    // A clan outpost's buildings (AW-260).
    const post = outpostOnHex(state, world, loc.bodyId, tile);
    if (post) {
      const here = currentOutpost(state, world)?.id === post.id;
      lines.push({ text: `${post.name}, ${outpostTitle(post)}`, color: UI.outpost });
      lines.push({ text: here ? "Enter it from the toolbar" : "Land or hop the ship into this region to use it", color: UI.muted });
    }
    const dep = depositAt(tile);
    const flora = floraAt(tile);
    const beast = creatureAt(tile);
    if (beast) {
      const how = beast.down ? "out cold: click, then Collect" : isHunter(beast.entry) ? "dangerous: click to capture" : `${beast.entry.temperament}: click to capture`;
      lines.push({ text: `${beast.entry.name} · ${how}`, color: beast.down ? UI.muted : isHunter(beast.entry) ? UI.danger : UI.accent });
    }
    if (flora) {
      lines.push({ text: `${flora.f.species} · ${floraStatus(flora.know, flora.f)}`, color: UI.good });
    }
    const local = surface.toLocal(tile.x, tile.y);
    const tileKnow = local ? peekKnowledge(state, loc.bodyId, local.region) : null;
    if (!local || !tileKnow || !isExplored(tileKnow, local.x, local.y)) lines.push({ text: "Not yet swept by sensors", color: UI.muted });
    if (dep) {
      const status = depositStatus(dep.know, dep.d);
      lines.push({
        text: `${COMMODITIES[dep.d.commodity].name} · ${status === "new" ? "unsurveyed" : status === "depleted" ? "worked out" : `${tonnes(remainingTonnes(dep.know, dep.d))} left`}`,
        color: COMMODITIES[dep.d.commodity].color,
      });
      if (terrain === Terrain.liquid) lines.push({ text: "Seabed deposit (dredge with the boat)", color: UI.cyan });
      if (terrain === Terrain.mountain) {
        const climb = effectiveStats(state).roverCanClimb;
        lines.push({ text: climb ? "Mountain deposit" : "Mountain deposit (needs all-terrain treads)", color: climb ? UI.muted : UI.danger });
      }
    }
    if (flora && terrain === Terrain.liquid) lines.push({ text: "Sea life (sample from the boat)", color: UI.cyan });
    if (dep && flora) lines.push({ text: "Click again to switch between them", color: UI.muted });
    if (!dep && !flora && local && tileKnow) {
      const sensedDep = tileKnow.sensed?.length && surface.deposits(local.region).some((d) => d.x === tile.x && d.y === tile.y && tileKnow.sensed!.includes(d.id) && !tileKnow.discovered.includes(d.id));
      const sensedFlora = tileKnow.floraSensed?.length && surface.flora(local.region).some((f) => f.x === tile.x && f.y === tile.y && tileKnow.floraSensed!.includes(f.id) && !tileKnow.floraFound.includes(f.id));
      if (sensedDep) lines.push({ text: "Unidentified deposit reading: drive closer to identify", color: UI.text });
      if (sensedFlora) lines.push({ text: "Unidentified plant reading: drive closer to identify", color: UI.good });
    }
    const site = dep !== undefined || flora !== undefined;
    const sea = terrain === Terrain.liquid;
    if (ashoreOn) {
      const ok = shoreTargets.some((n) => n.x === tile.x && n.y === tile.y);
      lines.push(ok ? { text: "Click to put the rover ashore here", color: UI.good } : { text: "Pick a lit shore hex beside the boat", color: UI.muted });
    } else if (isBoat && !sea && !site) {
      lines.push({ text: "Dry land: the boat sails open water only", color: UI.muted });
    } else if (!isBoat && sea && !site) {
      lines.push({ text: hasBoat(state) ? "Open water: take the boat out to sail it" : "Impassable", color: UI.muted });
    } else if (!sea && info.passable === "no") {
      lines.push({ text: "Impassable", color: UI.muted });
    } else if (!isBoat && needsClimber) {
      lines.push({ text: "Rover can't climb this", color: UI.muted });
    } else if (!rover) {
      lines.push({ text: sea && hasBoat(state) ? "Launch the boat to sail" : "Deploy the rover to drive", color: UI.muted });
    } else if (site && siteMismatch(tile)) {
      // AW-284: no route to a site this vehicle can't work; say which vehicle it needs instead.
      lines.push({ text: siteMismatch(tile) as string, color: UI.muted });
    } else {
      const plan = hoverPlan(tile);
      if (plan) {
        const bad = plan.energy > rover.energy;
        const strands = plan.back === null || plan.energy + plan.back > rover.energy;
        lines.push({
          text: `${isBoat ? "Sail" : "Drive"} ${formatDuration(plan.minutes * SHIFT_FACTOR)} · ${plan.energy.toFixed(1)} energy`,
          color: bad || strands ? UI.danger : UI.good,
        });
        if (bad) lines.push({ text: "Not enough energy", color: UI.danger });
        else if (strands) lines.push({ text: `Too far to return to ${homeName}${safeRangeOn(state) ? " · Safe range won't go" : ""}`, color: UI.danger });
      } else if (site && atSite(tile)) {
        lines.push({ text: `${isBoat ? "Boat" : "Rover"} is in range`, color: UI.good });
      } else if (!(rover.x === tile.x && rover.y === tile.y)) {
        lines.push({ text: "No route", color: UI.danger });
      }
      const wrong = dep ? vehicleMismatch(vehicle, sea, "deposit") : flora ? vehicleMismatch(vehicle, sea, "plants") : null;
      if (wrong) lines.push({ text: wrong, color: UI.muted });
    }
    return lines;
  };

  /** The surface tile under a canvas pixel (null off the planet or in a gap of the region grid). */
  const surfaceTileAt = (px: number, py: number): Vec2 | null => {
    const L = layoutRef.current;
    const tile = L ? tileAt(L, px, py) : null;
    return tile && surface.regionAt(tile.x, tile.y) !== null ? tile : null;
  };

  const onMove = (px: number, py: number): void => {
    if (dragRef.current?.moved) return;
    const tile = surfaceTileAt(px, py);
    hoverRef.current = tile ? { tile, px, py } : null;
  };

  const onClick = (px: number, py: number): void => {
    if (dragRef.current?.moved) return;
    const tile = surfaceTileAt(px, py);
    if (!tile || session.busy) return;
    if (ashoreOn) {
      if (!shoreTargets.some((n) => n.x === tile.x && n.y === tile.y)) {
        session.notify("Pick one of the lit shore hexes right beside the boat.", "error");
        return;
      }
      const r = session.act((s, w) => putRoverAshore(s, w, tile.x, tile.y));
      if (r.ok) {
        setAshoreMode(false);
        setFollowing(true);
        session.notify("The rover is ashore. The boat waits, moored offshore: drive back beside it and board to sail on.");
      }
      return;
    }
    if (moveMode && !rover) {
      const blocker = hopBlocker(tile);
      if (blocker) {
        session.notify(blocker, "error");
        return;
      }
      const r = session.act((s, w) => relocateShip(s, w, tile.x, tile.y));
      if (r.ok) {
        setMoveMode(false);
        setFollowing(true);
        const region = surface.regionAt(tile.x, tile.y);
        session.notify(`The ship set down at ${tile.x}, ${tile.y}${region !== null ? ` (region ${region + 1})` : ""}.`);
      }
      return;
    }
    // A creature on the hex: select it (capture is an order from its panel, not a drive).
    const beast = creatureAt(tile);
    if (beast && beast.key !== creatureKey) {
      setCreatureKey(beast.key);
      return;
    }
    const dep = depositAt(tile);
    const flora = floraAt(tile);
    // A deposit and a plant site can share a hex: repeated clicks alternate between them.
    if (dep && flora) {
      if (selected?.d.key === dep.d.key) setFloraKey(flora.f.key);
      else setSelectedKey(dep.d.key);
    } else if (dep) setSelectedKey(dep.d.key);
    else if (flora) setFloraKey(flora.f.key);
    else setHexSel(tile); // a bare hex: show its card (and drop any deposit selection); driving below is unchanged
    // AW-284: the wrong vehicle for the site (sea life from the rover) stays put; the panel says to take the boat.
    if (siteMismatch(tile)) return;
    void driveTo(tile, dep !== undefined || flora !== undefined);
  };

  // --- rover and ship actions (buttons and hotkeys share these) ------------------------------------

  const nearShip = rover !== null && hexDistance(rover, ship) <= 1;

  const doDeploy = (): void => {
    const r = session.act((s, w) => deployRover(s, w));
    if (!r.ok) return;
    setMoveMode(false);
    setFollowing(true);
    if (r.value.chargedHours >= 0.5) {
      session.notify(`Charged the rover's cells for ${formatDuration(r.value.chargedHours * HOUR)} before rolling out.`);
    }
  };

  const launchBlock = launchBoatBlockers(state, world)[0] ?? null;
  const doLaunch = (withRover: boolean): void => {
    const r = session.act((s, w) => launchBoat(s, w, withRover));
    if (!r.ok) return;
    setMoveMode(false);
    setAshoreMode(false);
    setFollowing(true);
    if (r.value.chargedHours >= 0.5) {
      session.notify(`Charged the ${withRover ? "boat's and rover's cells" : "boat's cells"} for ${formatDuration(r.value.chargedHours * HOUR)} before launching.`);
    }
  };

  const doBoard = (): void => {
    const r = session.act((s, w) => boardBoat(s, w));
    if (!r.ok) return;
    setFollowing(true);
    session.notify("The rover is back aboard the boat. Sail on, or put it ashore elsewhere.");
  };

  const doStow = (): void => {
    const r = session.act((s, w) => stowRover(s, w));
    if (!r.ok) return;
    setRechargeHint(false);
    setAshoreMode(false);
    setSelectedKey(null);
    setFloraKey(null);
    setHexSelRaw(null);
    session.notify(unloadingText(r.value));
  };

  const doRecharge = (): void => {
    const r = session.act((s, w) => rechargeRover(s, w));
    setRechargeHint(false);
    if (r.ok) {
      const parts = [
        r.value.hours > 0 ? `recharged the ${noun}'s cells in ${formatDuration(r.value.hours * HOUR)}` : "",
        r.value.samples > 0 ? `handed ${r.value.samples} sample${r.value.samples === 1 ? "" : "s"} to the ship's racks` : "",
      ].filter(Boolean);
      if (parts.length) session.notify(`${parts.join(" and ").replace(/^./, (c) => c.toUpperCase())}.`);
    }
  };

  /** The rover crew sweeps the whole fog of this region on their own (sim: autoExplore). It can pass days, so the clock time-lapses. */
  const doAutoExplore = (): void => {
    const region = world.surface(loc.bodyId).regionAt(ship.x, ship.y) ?? loc.region;
    const r = session.act((s, w) => autoExplore(s, w));
    // The sweep plays as a time-lapse: the motor runs for it (AW-281).
    if (r.ok && session.timelapse) audio.loopFor(isBoat ? "boat" : "rover", session.timelapse.durMs);
    setRechargeHint(false);
    if (!r.ok) return;
    const { before, after, days } = r.value;
    const range = `${Math.round(before * 100)}% → ${Math.round(after * 100)}%`;
    session.notify(
      after >= 0.999
        ? `Rover swept region ${region + 1}: ${range} in ${days.toFixed(1)} days.`
        : `Rover swept region ${region + 1}: ${range} in ${days.toFixed(1)} days. ${r.value.reason}`,
    );
  };

  const doWork = async (mark: DepositMark, maxTonnes = Infinity): Promise<void> => {
    const dep = mark.d;
    const blockers = workBlockers(state, world, mark.know, dep);
    if (blockers[0]) {
      session.notify(blockers[0], "error");
      return;
    }
    // A vehicle already beside the deposit moves onto it first, where you can see it.
    const rightVehicle = rover !== null && vehicleMismatch(vehicle, siteOnWater(world, loc.bodyId, dep), "deposit") === null;
    if (rightVehicle && rover && hexDistance(rover, dep) <= 1 && !(await driveTo(dep, true, true))) return;
    const name = COMMODITIES[dep.commodity].name.toLowerCase();
    const { result: r, xp } = session.actLearning((s, w) => workDeposit(s, w, dep.key, maxTonnes));
    if (!r.ok) return;
    const rep = r.value;
    const done = rep.stop === "deposit depleted";
    const loads = `${rep.loads} load${rep.loads === 1 ? "" : "s"}`;
    const head =
      rep.tonnes > 0 || rep.loads > 0
        ? `Crew hauled ${tonnes(rep.tonnes)} of ${name} in ${loads} over ${formatDuration(rep.minutes)}`
        : `Crew spent ${formatDuration(rep.minutes)} on the ${name} deposit and hauled nothing`;
    session.notify(`${head} — ${done ? "deposit worked out." : rep.detail}${xp ? ` ${xp}.` : ""}`, done || rep.stop === "hold full" || rep.stop === "target reached" ? "info" : "error");
    if (rep.incidents.length > 0) session.notify(`Along the way: ${rep.incidents.join(" ")}`, "error");
  };

  const doLiftOff = (): void => {
    session.act((s, w) => launch(s, w));
  };

  const toggleMoveMode = (): void => {
    if (rover) return;
    setMoveMode((m) => !m);
  };

  const stepRover = (dir: HexDir, repeat: boolean): void => {
    if (!rover) return;
    const to = step(rover.x, rover.y, dir);
    if (!canEnter(surface, to.x, to.y, mover.mobility)) {
      if (!repeat) session.notify(isBoat ? "The boat sails open water only." : "The rover can't go that way.", "error");
      return;
    }
    const path = planPath(surface, rover, to, mover, false);
    if (!path) return;
    if (!camRef.current.follow) setFollowing(true);
    void drive(path);
  };

  const rechargeHours = rover ? Math.max(0, energyMax - rover.energy) / roverChargePerHour(state) : 0;
  // Recharge also drops the living samples off at the racks (AW-269), so it's worth doing with full cells too.
  const samplesAboard = hasSamplesAboard(rover);
  const canRecharge = rover !== null && nearShip && (energyMax - rover.energy >= 0.5 || samplesAboard);
  const autoBlocker = rover !== null && !isBoat ? (autoExploreBlockers(state, world)[0] ?? null) : null;

  keyRef.current = (ev: KeyboardEvent): void => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const el = ev.target;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return;
    const key = ev.key.toLowerCase();
    if (key === "escape") {
      if (moveMode) setMoveMode(false);
      if (ashoreMode) setAshoreMode(false);
      return;
    }
    if (key === "+" || key === "=") {
      zoomBy(ZOOM_STEP);
      return;
    }
    if (key === "-" || key === "_") {
      zoomBy(1 / ZOOM_STEP);
      return;
    }
    if (key === "h") {
      // Home: center the map on the ship, as a list click centers on a deposit.
      if (session.state.encounter || session.encounterDebrief) return;
      if (rover) centreOn(ship);
      else setFollowing(true); // no rover out: the camera already follows the ship, so just pick it back up
      return;
    }
    if (session.busy) return;
    const dir = KEY_DIRS[key];
    if (dir) {
      if (!rover) return;
      ev.preventDefault();
      stepRover(dir, ev.repeat);
    } else if (key === "r") {
      if (!rover) doDeploy();
      else if (nearShip) doStow();
      else session.notify(isBoat ? "Sail the boat back to the ship first." : "Drive the rover back to the ship first.", "error");
    } else if (key === "b") {
      if (!rover && hasBoat(state)) {
        if (launchBlock) session.notify(launchBlock, "error");
        else doLaunch(true);
      }
    } else if (key === "f") {
      // The selected deposit, or the one the vehicle is beside (AW-258).
      const mark = selected ?? hereDep;
      if (mark) void doWork(mark, lastHaulTarget > 0 ? lastHaulTarget : Infinity);
      else session.notify("Select a deposit, or drive up to one.", "error");
    }
  };

  // The site whose verbs go on the action rail (AW-258, AW-259): the one selected on the map or in a list,
  // wherever it is (the verb drives there first), or else the one the rover or boat is on or beside.
  const hereOf = <T,>(items: T[], at: (t: T) => Vec2, chosen: T | null | undefined): T | null => {
    // Only while there's still work there: not once it's sampled or worked out.
    if (chosen && items.includes(chosen)) return chosen;
    if (!rover) return null;
    const close = items.filter((t) => hexDistance(rover, at(t)) <= 1 && vehicleMismatch(vehicle, siteOnWater(world, loc.bodyId, at(t)), "deposit") === null);
    return close.sort((a, b) => hexDistance(rover, at(a)) - hexDistance(rover, at(b)))[0] ?? null;
  };
  /** Drive beside a site if the vehicle isn't already; true once it's there. */
  const reach = async (site: Vec2): Promise<boolean> => (rover !== null && hexDistance(rover, site) <= 1) || driveTo(site, true, true);
  const farNote = (site: Vec2): string => (rover && hexDistance(rover, site) > 1 ? ` The ${noun} ${isBoat ? "sails" : "drives"} there first.` : "");
  const hereDep = hereOf(
    discovered.filter((m) => depositStatus(m.know, m.d) !== "depleted"),
    (m) => m.d,
    discovered.find((m) => m.d.key === selected?.d.key),
  );
  const hereFlora = hereOf(
    floraFound.filter((m) => floraStatus(m.know, m.f) !== "sampled"),
    (m) => m.f,
    floraFound.find((m) => m.f.key === selectedFlora?.f.key),
  );
  const workHere = (mark: DepositMark): void => {
    setSelectedKey(mark.d.key);
    void doWork(mark, lastHaulTarget > 0 ? lastHaulTarget : Infinity);
  };

  const activeMap = currentRegion(state, world);
  const present = activeMap ? ([...new Set(activeMap.terrain)] as Terrain[]).sort((a, b) => a - b) : [];
  const subject = rover ? noun : "ship";
  // What has to come back before the ship can move or lift off.
  const outText = isBoat ? (roverAboard ? "Bring the boat in and stow it and the rover" : "Bring the boat in and stow it") : parkedBoat ? "Stow the rover and the moored boat" : "Stow the rover";

  return (
    <>
      <div class="viewport surface-viewport" ref={wrapRef} onMouseDown={onMouseDown}>
        <Canvas
          draw={draw}
          onClick={onClick}
          onMove={onMove}
          onLeave={() => (hoverRef.current = null)}
          onWheel={(dy, x, y) => zoomBy(Math.exp(-dy * 0.0016), x, y)}
          animate
        />
        <div class="viewport-tools">
          <button class="btn" onClick={() => zoomBy(ZOOM_STEP)} title="Zoom in (+)">
            +
          </button>
          <button class="btn" onClick={() => zoomBy(1 / ZOOM_STEP)} title="Zoom out (−)">
            −
          </button>
          <button class="btn" onClick={() => setFollowing(true)} disabled={following} title={`Center the map on the ${subject} and follow it`}>
            Follow {subject}
          </button>
          <button class="btn" onClick={resetView} title={`Reset zoom and follow the ${subject}`}>
            Reset view
          </button>
        </div>
        <div class="surface-footer">
          <div class="viewport-hint">
            {ashoreOn
              ? "Click a lit shore hex beside the boat to put the rover ashore · Esc to cancel · H home · drag to pan, scroll to zoom"
              : moveMode && !rover
                ? "Click a clear tile to set the ship down · Esc to cancel · H home · drag to pan, scroll to zoom"
                : isBoat
                  ? "Click or Q/E/A/D/Z/C to sail · R stow at ship · F work selected seabed deposit · H home · drag to pan, scroll to zoom"
                  : rover
                    ? `Click or Q/E/A/D/Z/C to drive · R stow at ship · F work selected deposit${parkedBoat ? " · the boat waits offshore" : ""} · H home · drag to pan, scroll to zoom`
                    : `R deploy rover${hasBoat(state) ? " · B launch boat" : ""} · H home · Hover for terrain · drag to pan, scroll to zoom`}
          </div>
          <div class="surface-legend">
            {present.map((t) => (
              <span key={t} class="legend-item">
                <i
                  style={(() => {
                    // The legend shows a sample of the real texture, once the textures are in.
                    const url = terrainSwatch(worldPalette(body), t, 28, body.sea);
                    return url ? { background: `url(${url}) center / cover` } : { background: terrainHex(worldPalette(body), t, body.sea) };
                  })()}
                />
                {terrainName(body, t)}
                {TERRAIN_INFO[t].passable === "climb" && !canClimb ? " ✕" : ""}
              </span>
            ))}
          </div>
        </div>
        <ActionRail
          busy={busy}
          groups={[
            {
              label: isBoat ? "Boat" : "Rover",
              actions: [
                ...(!rover
                  ? [
                      { id: "deploy", icon: "rover" as const, label: "Deploy rover", hotkey: "R", detail: "Charge the cells and roll the rover out.", onClick: doDeploy },
                      ...(hasBoat(state)
                        ? [
                            {
                              id: "launch",
                              icon: "boatRover" as const,
                              label: "Launch boat",
                              hotkey: "B",
                              detail:
                                "Charge the cells and lower the survey boat into the water beside the ship. The rover rides on deck, ready to put ashore on another coast.",
                              blocked: launchBlock,
                              onClick: () => doLaunch(true),
                            },
                          ]
                        : []),
                    ]
                  : [
                      !isBoat && parkedBoat
                        ? {
                            // Put ashore from the boat: home is the moored boat, not the ship (AW-369).
                            id: "return",
                            icon: "home" as const,
                            label: "Return to the boat",
                            detail: "Drive back to the shore beside the moored boat.",
                            blocked: hexDistance(rover, parkedBoat) <= 1 ? "The rover is already beside the boat." : null,
                            onClick: () => void driveTo(parkedBoat, true),
                          }
                        : {
                            id: "return",
                            icon: "home" as const,
                            label: "Return to ship",
                            detail: isBoat ? "Sail back to the water beside the ship." : "Drive back to the ship.",
                            blocked: (isBoat ? nearShip : rover.x === ship.x && rover.y === ship.y) ? `The ${noun} is already at the ship.` : null,
                            onClick: () => void driveTo(isBoat ? homeSpot : ship, false),
                          },
                      {
                        id: "stow",
                        icon: "stow" as const,
                        label: "Stow & unload",
                        hotkey: "R",
                        detail: parkedBoat
                          ? `Unloads the cargo bed and recharges. The boat is still moored offshore, so the ship hops out and winches it aboard first: ${RECALL_FUEL} fuel and 3 h more. (Or drive the rover back aboard and sail it home.)`
                          : `Unloads the ${isBoat ? "hold" : "cargo bed"}${roverAboard ? " (and the rover on deck)" : ""} and recharges. 30 min.`,
                        blocked: !nearShip
                          ? `${isBoat ? "Sail the boat" : "Drive the rover"} back to the ship first.`
                          : fetchBoatBlocker(state),
                        onClick: doStow,
                      },
                      {
                        id: "recharge",
                        icon: "bolt" as const,
                        label: samplesAboard ? "Recharge & drop off samples" : "Recharge",
                        detail: `Top up the cells from the ship's reactor without stowing (${formatDuration(rechargeHours * HOUR)}), and hand any living samples over to the ship's racks.`,
                        blocked: !nearShip
                          ? `${isBoat ? "Sail the boat" : "Drive the rover"} back to the ship to recharge.`
                          : !canRecharge
                            ? `The ${noun}'s cells are already full, and there are no samples to drop off.`
                            : null,
                        onClick: doRecharge,
                      },
                      ...(!isBoat
                        ? [
                            {
                              id: "auto",
                              icon: "compass" as const,
                              label: "Auto-explore",
                              detail:
                                "The crew drive into this region's fog until it's swept, coming back to recharge as needed. Can take days. They collect nothing.",
                              blocked: autoBlocker,
                              onClick: doAutoExplore,
                            },
                          ]
                        : []),
                    ]),
                ...(isBoat && roverAboard
                  ? [
                      {
                        id: "ashore",
                        icon: "ashore" as const,
                        label: ashoreOn ? "Cancel putting ashore" : "Put rover ashore",
                        hotkey: ashoreOn ? "Esc" : undefined,
                        detail: "Pick a shore hex next to the boat and drive the rover off. The boat waits, moored. 20 min.",
                        blocked: !ashoreOn && shoreTargets.length === 0 ? "No drivable shore beside the boat: sail up to a coast first." : null,
                        active: ashoreOn,
                        onClick: () => setAshoreMode(!ashoreOn),
                      },
                    ]
                  : []),
                ...(!isBoat && parkedBoat && rover
                  ? [
                      {
                        id: "board",
                        icon: "board" as const,
                        label: "Board the boat",
                        detail: "Drive the rover back aboard the boat. 20 min.",
                        blocked: hexDistance(rover, parkedBoat) > 1 ? "Drive to the shore beside the boat first." : null,
                        onClick: doBoard,
                      },
                    ]
                  : []),
                ...(stranded || rover?.disabled
                  ? [
                      {
                        id: "recall",
                        icon: "rescue" as const,
                        label: `Recall ${noun}`,
                        tone: "danger" as const,
                        detail: `The ${noun} can't get home on its own. The ship hops over and winches ${isBoat || parkedBoat ? "everything" : "it"} aboard: ${RECALL_FUEL} fuel and 3 h.`,
                        blocked: state.ship.fuel < RECALL_FUEL ? `Needs ${RECALL_FUEL} fuel.` : null,
                        onClick: () => session.act((s, w) => recallRover(s, w)),
                      },
                    ]
                  : []),
              ],
            },
            {
              label: "Site",
              actions: [
                ...(hereDep && !hereDep.know.prospected.includes(hereDep.d.id)
                  ? [
                      {
                        id: "prospect",
                        icon: "prospect" as const,
                        label: `Prospect the ${COMMODITIES[hereDep.d.commodity].name.toLowerCase()}`,
                        detail: `Take core samples to learn the seam's size and depth.${farNote(hereDep.d)}`,
                        blocked:
                          vehicleMismatch(vehicle, siteOnWater(world, loc.bodyId, hereDep.d), "deposit") ??
                          (rover && rover.energy < PROSPECT_ENERGY ? `Core samples need ${PROSPECT_ENERGY} ${noun} energy.` : null),
                        onClick: async () => {
                          setSelectedKey(hereDep.d.key);
                          if (await reach(hereDep.d)) prospectNote(session, hereDep.d.key);
                        },
                      },
                    ]
                  : []),
                ...(hereDep
                  ? [
                      {
                        id: "work",
                        icon: "drill" as const,
                        label: `${siteOnWater(world, loc.bodyId, hereDep.d) ? "Dredge" : "Mine"} the ${COMMODITIES[hereDep.d.commodity].name.toLowerCase()}`,
                        hotkey: "F",
                        detail: `The crew ${siteOnWater(world, loc.bodyId, hereDep.d) ? "dredge" : "drill"} it and haul loads to the ship. Pick how much; times assume nothing goes wrong.`,
                        blocked: workBlockers(state, world, hereDep.know, hereDep.d)[0] ?? null,
                        onClick: () => workHere(hereDep),
                        // How much to bring up (AW-344), each with what it should take if nothing goes wrong.
                        menu: () =>
                          workBlockers(state, world, hereDep.know, hereDep.d).length > 0
                          ? []
                          : (() => {
                              // Before core samples the seam's size is a secret: no numbers until it's measured.
                              const measured = hereDep.know.prospected.includes(hereDep.d.id);
                              if (!measured) {
                                return [
                                  { id: "full", label: "Until the hold is full", max: Infinity },
                                  ...[25, 50, 100].map((t) => ({ id: `t${t}`, label: `Haul ${t} t`, max: t })),
                                ].map(({ id, label, max }) => ({
                                  id,
                                  label,
                                  detail: "Core samples first; the estimate comes once the seam is measured.",
                                  onClick: () => {
                                    setSelectedKey(hereDep.d.key);
                                    void doWork(hereDep, max);
                                  },
                                }));
                              }
                              const full = workEstimate(state, world, hereDep.d.key, Infinity);
                              const most = full.ok ? full.value.tonnes : 0;
                              const amounts: { id: string; label: string; max: number }[] = [
                                { id: "full", label: full.ok && full.value.stop === "deposit depleted" ? "Until the seam runs out" : "Until the hold is full", max: Infinity },
                                ...[25, 50, 100].filter((t) => most > t + 1).map((t) => ({ id: `t${t}`, label: `Haul ${t} t`, max: t })),
                                ...deliveryShortfalls(state, hereDep.d.commodity)
                                  .filter(({ short }) => most > short + 1)
                                  .map(({ contract, short }) => ({ id: `c${contract.id}`, label: `Haul ${short} t, for ${contract.title}`, max: short })),
                              ];
                              return amounts.map(({ id, label, max }) => {
                                const e = max === Infinity ? full : workEstimate(state, world, hereDep.d.key, max);
                                return {
                                  id,
                                  label,
                                  detail: estimateLine(e),
                                  blocked: !e.ok ? e.reason : e.value.tonnes <= 0 ? "Nothing would come up." : null,
                                  onClick: () => {
                                    setSelectedKey(hereDep.d.key);
                                    void doWork(hereDep, max);
                                  },
                                };
                              });
                            })(),
                      },
                    ]
                  : []),
                ...(hereFlora
                  ? [
                      {
                        id: "sample",
                        icon: "sample" as const,
                        label: `Sample the ${hereFlora.f.species}`,
                        detail: `Take a living sample into the sample cases.${farNote(hereFlora.f)}`,
                        blocked:
                          vehicleMismatch(vehicle, siteOnWater(world, loc.bodyId, hereFlora.f), "plants") ??
                          (rover && specimenRoomBlocker(state, rover, 1)
                            ? specimenRoomBlocker(state, rover, 1)
                            : rover && rover.energy < SAMPLE_ENERGY
                              ? `The sample kit needs ${SAMPLE_ENERGY} ${noun} energy.`
                              : null),
                        onClick: async () => {
                          setFloraKey(hereFlora.f.key);
                          if (!(await reach(hereFlora.f))) return;
                          const { result: r, xp } = session.actLearning((s, w) => collectSample(s, w, hereFlora.f.key));
                          if (r.ok) session.notify(`Collected a living sample of ${hereFlora.f.species}.${xp ? ` ${xp}.` : ""}`);
                        },
                      },
                    ]
                  : []),
              ],
            },
            {
              // The selected creature (AW-263 follow-up): capture it, or collect it once it's out cold.
              label: "Creature",
              actions:
                selectedCreature && rover
                  ? selectedCreature.down
                    ? [
                        {
                          id: "collect",
                          icon: "capture" as const,
                          label: `Collect the ${selectedCreature.entry.name}`,
                          detail: `Out cold: ${isBoat ? "sail" : "drive"} alongside and load it (${selectedCreature.entry.size} slot${selectedCreature.entry.size === 1 ? "" : "s"}, 30 min).`,
                          onClick: async () => {
                            if (hexDistance(rover, selectedCreature) > 1 && !(await driveTo(selectedCreature, true, true))) return;
                            const r = session.act((s, w) => collectCreature(s, w, selectedCreature.key));
                            if (r.ok) session.notify(`Loaded the ${r.value} into the sample cases.`);
                          },
                        },
                      ]
                    : [
                        (() => {
                          const odds = captureOdds(state, world, selectedCreature.key);
                          const why = captureBlockers(state, world, selectedCreature.key)[0] ?? null;
                          return {
                            id: "capture",
                            icon: "capture" as const,
                            label: `Capture the ${selectedCreature.entry.name}${odds ? ` (${Math.round(odds.chance * 100)}%)` : ""}`,
                            detail: odds
                              ? `${odds.method}: about ${Math.round(odds.energy)} energy and ${formatDuration(odds.minutes)}.${
                                  isHunter(selectedCreature.entry) ? ` ${Math.round(odds.injuryRisk * 100)}% chance someone is hurt.` : ""
                                }`
                              : undefined,
                            blocked: why,
                            tone: isHunter(selectedCreature.entry) ? ("danger" as const) : undefined,
                            onClick: () => session.act((s, w) => captureCreature(s, w, selectedCreature.key)),
                          };
                        })(),
                      ]
                  : selectedCreature
                    ? [
                        {
                          id: "capture",
                          icon: "capture" as const,
                          label: `Capture the ${selectedCreature.entry.name}`,
                          blocked: selectedCreature.entry.aquatic ? "Launch the boat first." : "Deploy the rover first.",
                          onClick: () => {},
                        },
                      ]
                    : [],
            },
            {
              // A relic of the Velesh (AW-312), buried in this region.
              label: "Velesh relic",
              actions:
                relicSitesHere(state, world).length > 0
                  ? [
                      {
                        id: "relic",
                        icon: "drill" as const,
                        label: "Dig up the relic",
                        detail: relicHere(state, world)
                          ? `Dig out what the Velesh left here and stow it aboard (${DIG_HOURS} hours).`
                          : "Their lost place is marked on the map: the teal ✕. Drive the rover onto it.",
                        blocked: digBlockers(state, world)[0] ?? null,
                        onClick: () => session.act((s, w) => digRelic(s, w)),
                      },
                    ]
                  : [],
            },
            {
              // Harrow's Reserve (AW-297): the pirate's ending, buried in this region.
              label: "Harrow's Reserve",
              actions: hoardRegionHere(state, world)
                ? [
                    {
                      id: "hoard",
                      icon: "drill" as const,
                      tone: "danger" as const,
                      label: "Raise Harrow's Reserve",
                      detail: hoardHere(state, world)
                        ? `Dig out the first-year plicite reserve (${HOARD_VALUE.toLocaleString()} cr) and retire on it. This ends your career.`
                        : "Harrow's log marks the spot: the brass ✕ on the map. Drive the rover onto it.",
                      blocked: hoardBlockers(state, world)[0] ?? null,
                      onClick: () =>
                        session.confirm({
                          title: "Raise the reserve and retire?",
                          text: "This ends your career: the game ends with your career report and a place in the hall of fame.",
                          confirmLabel: "Raise it and retire",
                          tone: "danger",
                          onConfirm: () => session.act((s, w) => raiseHoard(s, w), { timelapse: false }),
                        }),
                    },
                  ]
                : [],
            },
            {
              // A clan outpost in this region (AW-256): its services are on its own screen. The aliens' too (AW-279).
              label: "Outpost",
              actions: alienOutpostHere(state, world)
                ? [
                    {
                      id: "alien",
                      icon: "outpost" as const,
                      label: `Enter ${speciesOf(world)?.outpostName ?? "their outpost"}`,
                      detail: "Meet them: talk, trade, and learn what you can.",
                      onClick: () => session.go("alien"),
                    },
                  ]
                : currentOutpost(state, world)
                ? [
                    {
                      id: "outpost",
                      icon: "outpost" as const,
                      label: `Enter ${currentOutpost(state, world)!.name}`,
                      detail: "Its jobs, fuel and shop, and whatever else this clan offers.",
                      onClick: () => session.go("outpost"),
                    },
                  ]
                : [],
            },
            {
              label: "Ship",
              actions: [
                {
                  id: "move",
                  icon: "move" as const,
                  label: moveMode && !rover ? "Cancel move" : "Move ship",
                  hotkey: moveMode && !rover ? "Esc" : undefined,
                  detail: `Hop to another open tile anywhere on the planet: from ${hopBase.toFixed(1)} fuel, more the farther it goes, ${formatDuration(HOP_MINUTES)}. Cheaper than lifting off and landing again.`,
                  blocked: rover ? `${outText} before moving the ship.` : !moveMode && hopBase > state.ship.fuel ? `A hop needs at least ${hopBase.toFixed(1)} fuel.` : null,
                  active: moveMode && !rover,
                  onClick: toggleMoveMode,
                },
                {
                  id: "liftoff",
                  icon: "liftoff" as const,
                  label: `Lift off (${burnFuel.toFixed(1)} fuel)`,
                  detail: `Take the ship back to orbit. Ascent burns ${burnFuel.toFixed(1)} fuel; landing again costs the same.`,
                  blocked: rover ? `${outText} first.` : null,
                  onClick: doLiftOff,
                },
              ],
            },
          ]}
        />
        {rechargeHint && rover && nearShip && canRecharge && !busy && (
          <div class="recharge-hint" role="status">
            <span>
              {isBoat ? "Boat" : "Rover"} is beside the ship
              {energyMax - rover.energy >= 0.5
                ? ` at ${Math.round(pct(rover.energy, energyMax))}% energy. Top up the cells (${formatDuration(rechargeHours * HOUR)})${samplesAboard ? " and drop off the samples" : ""}?`
                : " with samples aboard. Drop them off at the racks?"}
            </span>
            <button class="btn primary" onClick={doRecharge}>
              {energyMax - rover.energy >= 0.5 ? "Recharge" : "Drop off"}
            </button>
            <button class="btn" title="Dismiss" onClick={() => setRechargeHint(false)}>
              Not now
            </button>
          </div>
        )}
      </div>
      <aside class="side surface-side">
        <RescuePanel session={session} busy={busy} />
        <OutlawRescue session={session} busy={busy} />
        <Section id="planet" level={2} title={body.name} summary={`region ${active + 1} · explored ${exploredPct}%`}>
          <div class="muted small">
            Region {active + 1} of {body.regions} · {KIND_LABEL[body.kind]}
          </div>
          <div class="small">
            {Math.round(body.tempC)} °C · {body.gravityG.toFixed(2)} g · {formatPressure(body.pressureAtm)}
          </div>
          <div class="explored-line small">Region explored: {exploredPct}%</div>
          <div class="bar explored-bar" title="Share of this region swept by rover sensors">
            <span style={{ width: `${exploredPct}%` }} />
          </div>
        </Section>

        {/* A clan outpost in this region (AW-23): fuel, its shop, the trading post. */}
        <OutpostPanel session={session} />
        <ShipPanel vehicles={[rover, roverAboard, parkedBoat].filter((v): v is RoverState => v !== null)} stats={stats} state={state} bodyId={loc.bodyId} />
        <RoverPanel
          rover={rover}
          parkedBoat={parkedBoat}
          roverAboard={roverAboard}
          energyMax={energyMax}
          cargoMax={cargoMax}
          homeName={homeName}
          state={state}
          homeEnergy={homeEnergy}
          stranded={stranded}
          onSafeRange={(on) => session.act((st) => setSafeRange(st, on), { timelapse: false })}
        />

        {discovered.length > 0 && (() => {
          const rows = discovered.map((m) => ({ m, dist: hexDistance(home, m.d), status: depositStatus(m.know, m.d) }));
          type Row = (typeof rows)[number];
          const byName = (x: Row, y: Row): number => COMMODITIES[x.m.d.commodity].name.localeCompare(COMMODITIES[y.m.d.commodity].name) || x.dist - y.dist;
          const byDist = (x: Row, y: Row): number => x.dist - y.dist;
          const order = depSort === "name" ? byName : byDist;
          const live = rows.filter((r) => r.status !== "depleted").sort(order);
          const spent = rows.filter((r) => r.status === "depleted").sort(order);
          // Untapped seams always show; worked-out ones fill whatever room is left.
          const spentShown = showAllDone ? spent : spent.slice(0, Math.max(0, LIST_ROOM - live.length));
          const row = ({ m, dist, status }: Row) => {
            const { d } = m;
            const c = COMMODITIES[d.commodity];
            const quote = lastKnownPrice(state, d.commodity);
            const priceTip = `${c.name}: ${quote.price} cr/t at the Intrepid (${quote.asOf === null ? "live" : `as of ${formatDate(quote.asOf)}`})`;
            // The Status cell speaks to the seam itself; the rest of the row still says which region it is in.
            const statusTip =
              status === "depleted"
                ? "Worked out"
                : status === "prospected"
                  ? `About ${tonnes(remainingTonnes(m.know, d))} of ${c.name.toLowerCase()} left`
                  : "Tonnage unknown: prospect it to measure the seam";
            return (
              <tr
                key={d.key}
                class={`${d.key === selected?.d.key ? "sel" : ""} ${status === "depleted" ? "dim" : ""}`}
                title={d.region !== active ? `In region ${d.region + 1}` : undefined}
                onClick={() => {
                  if (d.key === selected?.d.key) setSelectedKey(null);
                  else {
                    setSelectedKey(d.key);
                    centreOn(d);
                  }
                }}
              >
                <td title={priceTip}>
                  <i class="swatch" style={{ background: status === "depleted" ? "#5b6472" : c.color }} />
                  {(() => {
                    const reach = siteReach(state, world, loc.bodyId, d, d.depthM);
                    return (
                      <span class={`reach-${reach.tier}`} title={reach.why ?? "You can work this with the gear aboard"}>
                        {c.name}
                      </span>
                    );
                  })()}
                  {siteOnWater(world, loc.bodyId, d) && <span class="tag sea" title="Seabed deposit: dredge it from the boat"> seabed</span>}
                  {surface.terrainAt(d.x, d.y) === Terrain.mountain && (
                    <span class="tag" title="Up in the mountains: the drill rig needs all-terrain treads to reach it">
                      {" "}
                      mountains
                    </span>
                  )}
                </td>
                <td class="num">{dist}</td>
                <td title={statusTip}>
                  {status === "new" && <span class="tag new">new</span>}
                  {status === "prospected" && <span class="tag">{tonnes(remainingTonnes(m.know, d))}</span>}
                  {status === "depleted" && <span class="muted">depleted</span>}
                  {status !== "depleted" && d.depthM > stats.drillMaxDepthM && (
                    <span class="danger small" title={`${d.depthM} m down; the drill reaches ${stats.drillMaxDepthM} m`}>
                      {" "}
                      too deep
                    </span>
                  )}
                  {status !== "depleted" && d.depthM <= stats.drillMaxDepthM && mountainBlocker(state, world, loc.bodyId, d) && (
                    <span class="danger small" title="Up in the mountains: the rover needs all-terrain treads">
                      {" "}
                      needs treads
                    </span>
                  )}
                </td>
              </tr>
            );
          };
          return (
            <Section id="deposits" title="Deposits found" summary={`${live.length} untapped${spent.length ? ` · ${spent.length} worked out` : ""}`}>
              <table class="data deposit-table">
                <thead>
                  <tr>
                    <th class={`sortable ${depSort === "name" ? "on" : ""}`} title="Sort by commodity name" onClick={() => setDepSort("name")}>
                      Commodity{depSort === "name" ? " ▴" : ""}
                    </th>
                    <th class={`num sortable ${depSort === "dist" ? "on" : ""}`} title="Sort by distance" onClick={() => setDepSort("dist")}>
                      Dist{depSort === "dist" ? " ▴" : ""}
                    </th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {live.map(row)}
                  {live.length > 0 && spent.length > 0 && (
                    <tr class="sep-row">
                      <td colSpan={3}>Worked out ({spent.length})</td>
                    </tr>
                  )}
                  {spentShown.map(row)}
                  {spentShown.length < spent.length && (
                    <tr class="sep-row more-row" onClick={() => setShowAllDone(true)}>
                      <td colSpan={3}>Show {spent.length - spentShown.length} more worked out</td>
                    </tr>
                  )}
                </tbody>
              </table>
              <div class="muted small tbl-note">
                Everything found on this world. Distance in tiles from {rover ? `the ${noun}` : "the ship"}. Click a column header to sort;
                click a row to select it and center the map, again to deselect. Hover a commodity for its last known price at the Intrepid.
              </div>
            </Section>
          );
        })()}

        {floraFound.length > 0 && (() => {
          const rows = floraFound
            .map((m) => ({ m, dist: hexDistance(home, m.f), sampled: floraStatus(m.know, m.f) === "sampled" }))
            .sort((x, y) => (floraSort === "name" ? x.m.f.species.localeCompare(y.m.f.species) || x.dist - y.dist : x.dist - y.dist));
          const open = rows.filter((r) => !r.sampled);
          const done = rows.filter((r) => r.sampled);
          // Untapped sites always show; sampled ones fill whatever room is left.
          const doneShown = showAllDone ? done : done.slice(0, Math.max(0, LIST_ROOM - open.length));
          const row = ({ m, dist, sampled }: (typeof rows)[number]) => {
            const { f } = m;
            const rarity = floraRarity(f.species);
            const wanted = specimenResearchUses(state, f.species);
            const tip = [rarity ? `${f.species}: ${RARITY_LABEL[rarity]} specimen` : "", wanted.length ? `Research wants it: ${wanted.join(", ")}` : ""].filter(Boolean).join(". ");
            return (
              <tr
                key={f.key}
                class={`${f.key === selectedFlora?.f.key ? "sel" : ""} ${sampled ? "dim" : ""}`}
                title={f.region !== active ? `In region ${f.region + 1}` : undefined}
                onClick={() => {
                  if (f.key === selectedFlora?.f.key) setFloraKey(null);
                  else {
                    setFloraKey(f.key);
                    centreOn(f);
                  }
                }}
              >
                <td title={tip || undefined}>
                  <LeafMark species={f.species} sea={siteOnWater(world, loc.bodyId, f)} />
                  {(() => {
                    const reach = siteReach(state, world, loc.bodyId, f);
                    return (
                      <span class={`reach-${reach.tier}`} title={reach.why ?? "You can sample this with the gear aboard"}>
                        {f.species}
                      </span>
                    );
                  })()}
                  {wanted.length > 0 && !sampled && <span class="tag" title={`Bio-Assay: ${wanted.join(", ")}`}> research</span>}
                  {siteOnWater(world, loc.bodyId, f) && <span class="tag sea" title="Sea life: sample it from the boat"> sea</span>}
                </td>
                <td class="num">{dist}</td>
                <td>{sampled ? <span class="muted">sampled ✓</span> : <span class="tag new">new</span>}</td>
              </tr>
            );
          };
          return (
            <Section id="flora" title="Flora" summary={`${open.length} to sample${done.length ? ` · ${done.length} sampled` : ""}`}>
              <table class="data deposit-table">
                <thead>
                  <tr>
                    <th class={`sortable ${floraSort === "name" ? "on" : ""}`} title="Sort by species name" onClick={() => setFloraSort("name")}>
                      Species{floraSort === "name" ? " ▴" : ""}
                    </th>
                    <th class={`num sortable ${floraSort === "dist" ? "on" : ""}`} title="Sort by distance" onClick={() => setFloraSort("dist")}>
                      Dist{floraSort === "dist" ? " ▴" : ""}
                    </th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {open.map(row)}
                  {open.length > 0 && done.length > 0 && (
                    <tr class="sep-row">
                      <td colSpan={3}>Sampled ({done.length})</td>
                    </tr>
                  )}
                  {doneShown.map(row)}
                  {doneShown.length < done.length && (
                    <tr class="sep-row more-row" onClick={() => setShowAllDone(true)}>
                      <td colSpan={3}>Show {done.length - doneShown.length} more sampled</td>
                    </tr>
                  )}
                </tbody>
              </table>
              <div class="muted small tbl-note">
                Everything found on this world. Distance in tiles from {rover ? `the ${noun}` : "the ship"}. Click a column header to sort; click a
                row to select it and center the map, again to deselect.
              </div>
              <div class="flora-legend-row">
                <RarityLegend />
              </div>
            </Section>
          );
        })()}

        {creatures.length > 0 && (
          <Section id="creatures" title="Creatures" summary={`${creatures.length} seen`}>
            <table class="data deposit-table">
              <thead>
                <tr>
                  <th class={`sortable ${creatureSort === "name" ? "on" : ""}`} title="Sort by name" onClick={() => setCreatureSort("name")}>
                    Creature{creatureSort === "name" ? " ▴" : ""}
                  </th>
                  <th class={`num sortable ${creatureSort === "dist" ? "on" : ""}`} title="Sort by distance" onClick={() => setCreatureSort("dist")}>
                    Dist{creatureSort === "dist" ? " ▴" : ""}
                  </th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {[...creatures]
                  .sort((a, b) =>
                    creatureSort === "name"
                      ? a.entry.name.localeCompare(b.entry.name) || hexDistance(home, a) - hexDistance(home, b)
                      : hexDistance(home, a) - hexDistance(home, b),
                  )
                  .map((c) => (
                    <tr
                      key={c.key}
                      class={`${c.key === creatureKey ? "sel" : ""} ${c.down ? "dim" : ""}`}
                      onClick={() => {
                        // Like the flora and deposit rows (AW-273): select it and center the map on it.
                        if (c.key === creatureKey) setCreatureKey(null);
                        else {
                          setCreatureKey(c.key);
                          centreOn(c);
                        }
                      }}
                      title={c.entry.blurb}
                    >
                      <td>
                        <CreatureGlyph aquatic={!!c.entry.aquatic} color={TEMPERAMENT_COLOR[c.entry.temperament]} />
                        {c.entry.name}
                      </td>
                      <td class="num">{hexDistance(home, c)}</td>
                      <td>
                        {c.down ? (
                          <span class="muted">out cold</span>
                        ) : isHunter(c.entry) ? (
                          <span class="tag danger">{c.entry.temperament === "hostile" ? "hunter" : "territorial"}</span>
                        ) : (
                          <span class="muted">{c.entry.temperament}</span>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </Section>
        )}

        {/* What's selected, on the map or in a list above: its detail comes last (docs/ui_design.md). */}
        <div ref={detailRef} class="side-detail">
        {(() => {
          // The other site on the same hex, if any, so it can be reached from here too.
          const twinDep = selectedFlora ? depositAt(selectedFlora.f) : undefined;
          const twinFlora = !selectedFlora && selected ? floraAt(selected.d) : undefined;
          if (!twinDep && !twinFlora) return null;
          return (
            <div class="panel small twin-note">
              Also on this hex:{" "}
              {twinDep ? (
                <button class="btn" onClick={() => setSelectedKey(twinDep.d.key)}>
                  {COMMODITIES[twinDep.d.commodity].name} deposit
                </button>
              ) : (
                twinFlora && (
                  <button class="btn" onClick={() => setFloraKey(twinFlora.f.key)}>
                    {twinFlora.f.species}
                  </button>
                )
              )}
            </div>
          );
        })()}
        {selectedCreature ? (
          <CreaturePanel session={session} creature={selectedCreature} rover={rover} goTo={() => driveTo(selectedCreature, true, true)} busy={busy} />
        ) : selectedFlora ? (
          <FloraPanel
            session={session}
            site={selectedFlora.f}
            know={selectedFlora.know}
            rover={rover}
            atSite={atSite(selectedFlora.f)}
            goTo={() => driveTo(selectedFlora.f, true, true)}
            drive={() => void driveTo(selectedFlora.f, true)}
            busy={busy}
          />
        ) : hexSel && hexData ? (
          <HexPanel info={hexData} onClose={() => setHexSelRaw(null)} />
        ) : selected ? (
          <DepositPanel
            session={session}
            dep={selected.d}
            know={selected.know}
            rover={rover}
            atSite={atSite(selected.d)}
            goTo={() => driveTo(selected.d, true, true)}
            drive={() => void driveTo(selected.d, true)}
            work={(max) => void doWork(selected, max)}
            busy={busy}
          />
        ) : (
          discovered.length === 0 &&
          floraFound.length === 0 &&
          creatures.length === 0 && (
            <div class="panel muted small">
              {rover
                ? `Nothing detected nearby yet. ${isBoat ? "Sail the boat" : "Drive the rover"} around to sweep with its sensors.`
                : "Deploy the rover to start surveying."}
            </div>
          )
        )}

        </div>
      </aside>
    </>
  );
}

function RoverPanel({
  rover,
  parkedBoat,
  roverAboard,
  energyMax,
  cargoMax,
  homeName,
  state,
  homeEnergy,
  stranded,
  onSafeRange,
}: {
  rover: RoverState | null;
  /** The boat moored offshore while the rover is ashore. */
  parkedBoat: RoverState | null;
  /** The rover riding the boat's deck. */
  roverAboard: RoverState | null;
  /** Cell and hold capacity of the vehicle being driven. */
  energyMax: number;
  cargoMax: number;
  homeName: string;
  state: GameState;
  homeEnergy: number | null;
  stranded: boolean;
  onSafeRange: (on: boolean) => void;
}) {
  const boat = rover !== null && vehicleOf(rover) === "boat";
  const safe = safeRangeOn(state);
  const noun = boat ? "boat" : "rover";
  const energyLow = rover !== null && (stranded || rover.energy < energyMax * 0.3);
  const tight = rover !== null && !stranded && homeEnergy !== null && rover.energy < homeEnergy * 1.3;
  const bedT = rover ? cargoTonnes(rover.cargo) : 0;
  const roverSamples = specimenCount(rover?.specimens);
  const slots = roverSpecimenSlots(state);
  const stats = effectiveStats(state);
  const title = boat ? "Boat" : "Rover";
  const other = boat ? roverAboard : parkedBoat;
  const otherName = boat ? "Rover (on deck)" : "Boat (moored offshore)";
  return (
    <Section id="rover" title={title} summary={rover ? `energy ${Math.round(rover.energy)} / ${energyMax}` : "stowed"}>
      {rover ? (
        <>
          <dl class="kv">
            <dt>Energy</dt>
            <dd>
              {Math.round(rover.energy)} / {energyMax}
            </dd>
          </dl>
          <div class={`bar ${energyLow || tight ? "warn" : ""}`}>
            <span style={{ width: `${pct(rover.energy, energyMax)}%` }} />
          </div>
          {stranded ? (
            <p class="danger small act-note">
              {homeEnergy === null
                ? `No route back to ${homeName} for this ${noun}.`
                : `Not enough energy to get home (needs ${homeEnergy.toFixed(1)}).`}
            </p>
          ) : (
            tight &&
            homeEnergy !== null && (
              <p class="accent small act-note">Energy is getting tight: the trip home takes {homeEnergy.toFixed(1)}.</p>
            )
          )}
          <label
            class="small safe-range"
            title={`Safe range: the ${noun} won't drive anywhere it couldn't get back to ${homeName} from, and drilling, prospecting and sampling stop short of the energy the trip home needs.`}
          >
            <input type="checkbox" checked={safe} onChange={(e) => onSafeRange((e.currentTarget as HTMLInputElement).checked)} /> Safe range
            <span class="muted">{safe ? "· won't strand itself" : "· off: it can run itself dry"}</span>
          </label>
          {rover.disabled ? (
            <p class="danger small act-note">Wrecked by a creature: it can't move. Recall it with the ship.</p>
          ) : (
            (rover.hull ?? stats.roverHull) < stats.roverHull && (
              <p class="accent small act-note">
                Plating {Math.round(rover.hull ?? 0)} / {stats.roverHull}: the engineer patches it while the cells recharge at the ship.
              </p>
            )
          )}
          {state.ship.roverWrecked && !rover.disabled && <p class="danger small act-note">Gear offline (stun prod, nets, weapons) until the Intrepid's yard repairs it.</p>}
          <dl class="kv spaced">
            <dt>{boat ? "Hold" : "Cargo bed"}</dt>
            <dd>
              {tonnes(bedT)} / {tonnes(cargoMax)}
            </dd>
          </dl>
          <div class="bar">
            <span style={{ width: `${pct(bedT, cargoMax)}%` }} />
          </div>
          <CargoChips cargo={rover.cargo} />
          <dl class="kv spaced">
            <dt>Sample cases</dt>
            <dd class={roverSamples >= slots ? "accent" : ""}>
              {roverSamples} / {slots}
            </dd>
          </dl>
          <div class={`bar ${roverSamples >= slots ? "warn" : ""}`}>
            <span style={{ width: `${pct(roverSamples, slots)}%` }} />
          </div>
          <SpecimenChips specimens={rover.specimens} />
          {other && (
            <div class="other-vehicle small">
              <div class="muted">{otherName}</div>
              <div>
                Energy {Math.round(other.energy)} / {vehicleEnergyMax(state, vehicleOf(other))}
                {cargoTonnes(other.cargo) > 0.05 && <span class="muted"> · hold {tonnes(cargoTonnes(other.cargo))}</span>}
                {specimenCount(other.specimens) > 0 && <span class="muted"> · {specimenCount(other.specimens)} samples</span>}
              </div>
            </div>
          )}
        </>
      ) : (
        <p class="muted small">Stowed aboard.</p>
      )}
    </Section>
  );
}

function ShipPanel({
  vehicles,
  stats,
  state,
  bodyId,
}: {
  /** Every vehicle that's out (the one being driven, the rover on deck, the moored boat). */
  vehicles: RoverState[];
  stats: ReturnType<typeof effectiveStats>;
  state: GameState;
  bodyId: string;
}) {
  const hold = cargoTonnes(state.ship.cargo);
  const fuelPct = pct(state.ship.fuel, stats.fuelCapacity);
  const roverSamples = vehicles.reduce((n, v) => n + specimenCount(v.specimens), 0);
  const shipSamples = specimenCount(state.ship.specimens);
  const jobs = (state.contracts ?? []).filter(
    (c) => c.status === "active" && c.kind === "specimens" && (c.bodyId === bodyId || (!!c.species && (c.bodyIds ?? []).includes(bodyId))),
  );
  return (
    <Section id="ship" title="Ship" summary={`hold ${tonnes(hold)} / ${tonnes(stats.cargoCapacityT)} · fuel ${Math.round(state.ship.fuel)}`}>
      <dl class="kv">
        <dt>Hold</dt>
        <dd>
          {tonnes(hold)} / {tonnes(stats.cargoCapacityT)}
        </dd>
      </dl>
      <div class="bar">
        <span style={{ width: `${pct(hold, stats.cargoCapacityT)}%` }} />
      </div>
      <CargoChips cargo={state.ship.cargo} />
      {(shipSamples > 0 || roverSamples > 0) && (
        <>
          <dl class="kv spaced">
            <dt>Ship racks</dt>
            <dd>
              {shipSamples} / {shipSpecimenSlots(state)}
            </dd>
          </dl>
          <div class="bar">
            <span style={{ width: `${pct(shipSamples, shipSpecimenSlots(state))}%` }} />
          </div>
          <SpecimenChips specimens={state.ship.specimens} />
        </>
      )}
      {jobs.map((c) => {
        const inRover = vehicles.reduce((n, v) => n + contractSpecimens(v.specimens, c), 0);
        const aboard = contractSpecimens(state.ship.specimens, c);
        const need = c.count ?? 0;
        const have = inRover + aboard;
        return (
          <div key={c.id} class="contract-note small" title={c.text}>
            <span class="accent">◆</span> {c.title}: {have} / {need} samples{" "}
            <span class="muted">
              ({inRover} in the field, {aboard} aboard)
            </span>
            {have >= need && <div class="good">Enough collected. Stow everything, lift off, and hand it in at the Intrepid.</div>}
          </div>
        );
      })}
      <dl class="kv spaced">
        <dt>Fuel</dt>
        <dd>
          {state.ship.fuel.toFixed(1)} / {stats.fuelCapacity}
        </dd>
      </dl>
      <div class={`bar ${fuelPct < 20 ? "warn" : ""}`}>
        <span style={{ width: `${fuelPct}%` }} />
      </div>
    </Section>
  );
}

function SpecimenChips({ specimens }: { specimens: Record<string, number> | undefined }) {
  const list = Object.entries(specimens ?? {}).filter(([, n]) => n > 0);
  if (list.length === 0) return null;
  return (
    <div class="cargo-chips">
      {list.map(([key, n]) => (
        <span key={key} class="cargo-chip">
          <LeafMark species={key.split("|")[1] ?? key} />
          {key.split("|")[1] ?? key} ×{n}
        </span>
      ))}
    </div>
  );
}

function CargoChips({ cargo }: { cargo: Parameters<typeof cargoList>[0] }) {
  const list = cargoList(cargo);
  if (list.length === 0) return null;
  return (
    <div class="cargo-chips">
      {list.map((c) => (
        <span key={c.id} class="cargo-chip">
          <i class="swatch" style={{ background: COMMODITIES[c.id].color }} />
          {c.name} {tonnes(c.tonnes)}
        </span>
      ))}
    </div>
  );
}

/** The Selected Hex card (playtest 13): what the player can learn about, and do with, a plain hex they clicked. */
function HexPanel({ info, onClose }: { info: HexInfo; onClose: () => void }) {
  const { route, parked, ship } = info;
  const vName = route ? (route.vehicle === "boat" ? "Boat" : "Rover") : "";
  const go = route?.vehicle === "boat" ? "sail" : "drive";
  return (
    <Section id="hex" title="Selected hex" class="deposit-panel hex-panel" revealKey={`${info.x},${info.y}`} summary={info.terrain}>
      <div class="hex-head">
        <span class="hex-title">{info.terrain}</span>
        {!info.explored && (
          <span class="tag" title="Not yet swept by the rover's sensors: only orbital readings">
            unexplored
          </span>
        )}
        <button class="btn hex-close" title="Close" aria-label="Close selected hex" onClick={onClose}>
          ×
        </button>
      </div>
      {info.outpost && (
        <div class="small hex-outpost">
          <OutpostIcon /> <b>{info.outpost.name}</b>, {info.outpost.title}.{" "}
          <span class="muted">{info.outpost.here ? "Enter it from the toolbar." : "Land or hop the ship into this region to use it."}</span>
        </div>
      )}
      <dl class="kv">
        <dt>Position</dt>
        <dd>
          {info.x}, {info.y}
          {info.region !== null && <span class="muted"> (region {info.region + 1})</span>}
        </dd>
        <dt>From ship</dt>
        <dd>{info.shipKm} km</dd>
        {route && (
          <>
            <dt>{vName}</dt>
            <dd class="hex-reason">
              {route.km} km
              {route.reachable ? (
                route.km === 0 ? (
                  <span class="muted"> · it is here</span>
                ) : (
                  <>
                    <span>
                      {" "}
                      · {go} {route.hours} h, {route.energy} energy{" "}
                    </span>
                    <span class={route.enough ? "good" : "danger"}>({route.enough ? "enough charge" : "not enough charge"})</span>
                  </>
                )
              ) : (
                <span class="danger"> · {route.reason}</span>
              )}
            </dd>
          </>
        )}
        {parked && (
          <>
            <dt>{parked.vehicle === "boat" ? "Boat (moored)" : "Rover (parked)"}</dt>
            <dd>{parked.km} km</dd>
          </>
        )}
        <dt>Ship hop</dt>
        <dd class="hex-reason">
          {ship.canSetDown ? (
            <>
              <span class="good">can set down</span>
              <span> · {ship.fuel?.toFixed(1)} fuel</span>
              {ship.reason && <span class="danger"> · {ship.reason}</span>}
            </>
          ) : (
            <span class="muted">{ship.reason}</span>
          )}
        </dd>
      </dl>
    </Section>
  );
}

function FloraPanel({
  session,
  site,
  know,
  rover,
  atSite,
  goTo,
  drive,
  busy,
}: {
  session: GameSession;
  site: SurfaceFlora;
  know: RegionKnowledge;
  rover: RoverState | null;
  atSite: boolean;
  /** Drives the rover onto the site (if it isn't there yet); resolves true once it is. */
  goTo: () => Promise<boolean>;
  drive: () => void;
  busy: boolean;
}) {
  const sampled = floraStatus(know, site) === "sampled";
  // The specimen's pixel portrait (AW-225), from the compendium atlas.
  const sprites = useSpriteIndex();
  const floraEntry = FLORA_BY_NAME.get(site.species);
  const dist = rover ? hexDistance(rover, site) : null;
  const near = dist !== null && dist <= 1;
  const loc = session.state.location;
  const wet = siteOnWater(session.world, loc.kind === "surface" ? loc.bodyId : "", site);
  const vehicle = rover ? vehicleOf(rover) : null;
  const noun = vehicle === "boat" ? "boat" : "rover";
  const wrong = vehicleMismatch(vehicle, wet, "plants");
  const blockers: string[] = [];
  if (sampled) blockers.push("Already sampled here.");
  if (wrong) blockers.push(wrong);
  else if (rover) {
    if (!near && !sampled) blockers.push(`The ${noun} is ${dist} tiles away: ${vehicle === "boat" ? "sail" : "drive"} it next to the ${wet ? "sea life" : "plants"}.`);
    // Room in the cases, and in the ship's racks once it's home (AW-269).
    const noRoom = specimenRoomBlocker(session.state, rover, 1);
    if (noRoom) blockers.push(noRoom);
    if (rover.energy < SAMPLE_ENERGY) blockers.push(`The sample kit needs ${SAMPLE_ENERGY} ${noun} energy.`);
  }
  const collect = async (): Promise<void> => {
    if (!(await goTo())) return;
    const { result: r, xp } = session.actLearning((s, w) => collectSample(s, w, site.key));
    if (r.ok) session.notify(`Collected a living sample of ${site.species}.${xp ? ` ${xp}.` : ""}`);
  };
  return (
    <Section id="plants" title="Selected plants" class="deposit-panel" revealKey={site.key} summary={site.species}>
      <div class="creature-head">
        {floraEntry && <CompIcon index={sprites} entryKey={compendiumKey("flora", floraEntry.id)} color={floraEntry.color} found />}
        <div>
          <div class="dep-title">
            <LeafMark species={site.species} big sea={wet} />
            <span>{site.species}</span>
          </div>
          <div class="dep-title">
            <span class={`tag ${sampled ? "" : "new"}`}>{sampled ? "sampled" : "unsampled"}</span>
            {wet && <span class="tag sea">sea life</span>}
          </div>
        </div>
      </div>
      <dl class="kv">
        <dt>Position</dt>
        <dd>
          {site.x}, {site.y} <span class="muted">(region {site.region + 1})</span>
          {dist !== null && <span class="muted"> · {dist} tiles</span>}
        </dd>
      </dl>
      {blockers.length > 0 && (
        <ul class="blockers">
          {blockers.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      )}
      <div class="btn-row dep-actions">
        {rover && !wrong && !atSite && !sampled && (
          <button class="btn" disabled={busy} onClick={drive}>
            {vehicle === "boat" ? "Sail there" : "Drive there"}
          </button>
        )}
        <button class="btn primary" disabled={busy || blockers.length > 0} onClick={() => void collect()}>
          Collect sample ({formatDuration(SAMPLE_MINUTES * SHIFT_FACTOR)})
        </button>
      </div>
      {blockers.length === 0 && (
        <p class="muted small act-note">
          Uses {SAMPLE_ENERGY} {noun} energy. Samples ride in the {noun}'s cases until you stow it.
        </p>
      )}
    </Section>
  );
}

/** Take core samples and say what they showed, and what the science officer learned (AW-343, AW-345). */
function prospectNote(session: GameSession, key: SiteKey): void {
  const { result: r, xp } = session.actLearning((s, w) => prospect(s, w, key));
  if (!r.ok) return;
  const found = surfaceDeposit(session.state, session.world, key);
  const left = found ? tonnes(remainingTonnes(found.know, found.deposit)) : "?";
  session.notify(`Core samples: about ${left} of ${COMMODITIES[r.value.commodity].name.toLowerCase()} down there.${xp ? ` ${xp}.` : ""}`);
}

/** Work estimates for the Mine menu and the deposit panel (AW-344), kept until anything changes. */
const estimates = new Map<string, ReturnType<typeof estimateWork>>();
function workEstimate(state: GameState, world: World, key: SiteKey, maxTonnes: number): ReturnType<typeof estimateWork> {
  const loc = state.location;
  const r = loc.kind === "surface" ? loc.rover : null;
  const k = `${state.seed}|${state.time}|${key}|${maxTonnes}|${r ? `${r.x},${r.y},${r.energy.toFixed(2)},${cargoTonnes(r.cargo)}` : "-"}|${cargoTonnes(state.ship.cargo)}`;
  let e = estimates.get(k);
  if (!e) {
    if (estimates.size > 40) estimates.clear();
    e = estimateWork(state, world, key, maxTonnes);
    estimates.set(k, e);
  }
  return e;
}

/** "42 t in about 9 h · +30 engineering XP" */
function estimateLine(e: ReturnType<typeof estimateWork>): string {
  if (!e.ok) return e.reason;
  if (e.value.tonnes <= 0) return "Nothing would come up: the crew can't get a load home from here.";
  const xp = xpLine(e.value.xp);
  return `${tonnes(e.value.tonnes)} in about ${formatDuration(e.value.minutes)}${xp ? ` · ${xp}` : ""}`;
}

/** The last haul amount picked on a deposit panel (0 = until the hold is full). UI preference only. */
let lastHaulTarget = 0;

function DepositPanel({
  session,
  dep,
  know,
  rover,
  atSite,
  goTo,
  drive,
  work,
  busy,
}: {
  session: GameSession;
  dep: SurfaceDeposit;
  know: RegionKnowledge;
  rover: RoverState | null;
  atSite: boolean;
  /** Drives the rover onto the deposit (if it isn't there yet); resolves true once it is. */
  goTo: () => Promise<boolean>;
  drive: () => void;
  work: (maxTonnes?: number) => void;
  busy: boolean;
}) {
  // How much to haul: "until full" by default; the choice sticks between deposits.
  const [haulTarget, setHaulTarget] = useState<number>(lastHaulTarget);
  const stats = effectiveStats(session.state);
  const commodity = COMMODITIES[dep.commodity];
  const status = depositStatus(know, dep);
  const prospected = know.prospected.includes(dep.id);
  const isSite = know.drillSites.includes(dep.id);
  const dist = rover ? hexDistance(rover, dep) : null;
  const near = dist !== null && dist <= 1;
  const remaining = remainingTonnes(know, dep);
  const tooDeep = dep.depthM > stats.drillMaxDepthM;
  const rate = drillRate(session.state, dep);
  const loc0 = session.state.location;
  const mountain = loc0.kind === "surface" && session.world.surface(loc0.bodyId).terrainAt(dep.x, dep.y) === Terrain.mountain;
  const peak = loc0.kind === "surface" ? mountainBlocker(session.state, session.world, loc0.bodyId, dep) : null;
  // Seabed seams are dredged from the boat (AW-17); everything else is the rover's.
  const loc = session.state.location;
  const wet = siteOnWater(session.world, loc.kind === "surface" ? loc.bodyId : "", dep);
  const vehicle = rover ? vehicleOf(rover) : null;
  const noun = vehicle === "boat" ? "boat" : "rover";
  const go = vehicle === "boat" ? "sail" : "drive";
  const wrong = vehicleMismatch(vehicle, wet, "deposit");
  const bedName = vehicle === "boat" ? "hold" : "cargo bed";
  const room = rover ? vehicleCargoT(session.state, vehicle as Vehicle) - cargoTonnes(rover.cargo) : 0;
  const dredge = wet ? "Dredge" : "Drill";

  const workBlock = workBlockers(session.state, session.world, know, dep);

  const placement: string[] = [];
  if (wrong) placement.push(wrong);
  else if (!near) placement.push(`The ${noun} is ${dist} tiles away: ${go} it next to the deposit.`);

  // Assayer (science): prospecting works from two hexes out, in half the time. Drilling still needs the vehicle beside the seam.
  const pRange = prospectRange(session.state);
  const prospectBlockers: string[] = [];
  if (wrong) prospectBlockers.push(wrong);
  else if (dist !== null && dist > pRange) {
    prospectBlockers.push(`The ${noun} is ${dist} tiles away: ${go} it ${pRange > 1 ? `within ${pRange} tiles of` : "next to"} the deposit.`);
  }
  const prospectMinutes = PROSPECT_MINUTES * SHIFT_FACTOR * (hasPerk(session.state, "assayer") ? 0.5 : 1);
  if (rover && !wrong && rover.energy < PROSPECT_ENERGY) prospectBlockers.push(`Core samples need ${PROSPECT_ENERGY} ${noun} energy.`);

  const drillBlockers = [...placement];
  if (status === "depleted") drillBlockers.push("This deposit is worked out.");
  if (tooDeep) drillBlockers.push(`The seam is ${dep.depthM} m down and the drill only reaches ${stats.drillMaxDepthM} m. A better drill would get it.`);
  if (peak) drillBlockers.push(peak);
  if (rover && !wrong && room <= 0.05) drillBlockers.push(`The ${noun}'s ${bedName} is full. ${go === "sail" ? "Sail" : "Drive"} back to the ship and unload.`);
  const setupEnergy = isSite ? 0 : DRILL_SETUP_ENERGY;
  if (rover && !wrong && rover.energy < setupEnergy + 0.5) drillBlockers.push(`Not enough ${noun} energy to run the ${wet ? "dredge" : "drill"}.`);

  const hoursFull = rover && !wrong
    ? Math.max(0, Math.min(remaining / rate, room / rate, (rover.energy - setupEnergy) / DRILL_ENERGY_PER_HOUR))
    : 0;
  const hours4 = Math.min(4, hoursFull);
  const setupMin = isSite ? 0 : DRILL_SETUP_MINUTES;

  const runProspect = async (): Promise<void> => {
    if (!(dist !== null && dist <= pRange) && !(await goTo())) return;
    prospectNote(session, dep.key);
  };

  const runDrill = async (maxHours: number): Promise<void> => {
    if (!(await goTo())) return;
    const r = session.act((s, w) => drill(s, w, dep.key, maxHours));
    if (!r.ok) return;
    const { tonnes: got, hours, depleted, roverFull, incident } = r.value;
    const why = incident ? "interrupted" : depleted ? "deposit worked out" : roverFull ? `${bedName} full` : hours < maxHours - 0.01 ? `${noun} energy low` : "";
    session.notify(`${wet ? "Dredged" : "Drilled"} ${tonnes(got)} of ${commodity.name.toLowerCase()} in ${formatDuration(hours * HOUR * SHIFT_FACTOR)}${why ? ` (${why})` : ""}.`);
    if (incident) session.notify(incident, "error");
  };

  return (
    <Section id="deposit" title="Selected deposit" class="deposit-panel" revealKey={dep.key} summary={commodity.name}>
      <div class="dep-title" title={commodity.blurb}>
        <i class="swatch big" style={{ background: status === "depleted" ? "#5b6472" : commodity.color }} />
        <span>{commodity.name}</span>
        <span class={`tag ${status}`}>{status === "new" ? "unsurveyed" : status}</span>
        {wet && <span class="tag sea">seabed</span>}
        {mountain && <span class={`tag ${peak ? "danger" : ""}`} title={peak ?? "Up in the mountains: your all-terrain treads reach it"}>mountains</span>}
      </div>
      <p class="muted small blurb">{commodity.blurb}</p>
      <dl class="kv">
        <dt>Position</dt>
        <dd>
          {dep.x}, {dep.y} <span class="muted">(region {dep.region + 1})</span>
          {dist !== null && <span class="muted"> · {dist} tiles</span>}
        </dd>
        {prospected ? (
          <>
            <dt>Remaining</dt>
            <dd class="accent">{tonnes(remaining)}</dd>
            <dt>Depth</dt>
            <dd class={tooDeep ? "danger" : ""}>
              {dep.depthM} m{tooDeep ? ` (drill max ${stats.drillMaxDepthM} m)` : ""}
            </dd>
            <dt>Drill rate</dt>
            <dd title="A richer seam drills faster">{rate.toFixed(2)} t/h</dd>
            {isSite && (
              <>
                <dt>Drill rig</dt>
                <dd class="accent">set up</dd>
              </>
            )}
          </>
        ) : (
          <>
            <dt>Seam</dt>
            <dd class="muted">size and depth unknown</dd>
          </>
        )}
      </dl>

      <div class="work-block">
        <button
          class="btn primary big work-btn"
          disabled={busy || workBlock.length > 0}
          title={workBlock[0] ?? "Crew prospects, drills and hauls loads home until the deposit is worked out, the hold is full, or they've hauled the amount you picked (F)"}
          onClick={() => work(haulTarget > 0 ? haulTarget : undefined)}
        >
          Work this deposit
        </button>
        <label class="haul-target small muted" title="Stop once this much has been hauled into the hold">
          Haul{" "}
          <select
            value={String(haulTarget)}
            onChange={(e) => {
              const v = Number((e.target as HTMLSelectElement).value);
              lastHaulTarget = v;
              setHaulTarget(v);
            }}
          >
            <option value="0">until the hold is full</option>
            {[20, 50, 100, 150, 200, 300].map((t) => (
              <option key={t} value={String(t)}>
                up to {t} t
              </option>
            ))}
            {deliveryShortfalls(session.state, dep.commodity).map(({ contract, short }) => (
              <option key={contract.id} value={String(short)}>
                up to {short} t, for {contract.title}
              </option>
            ))}
          </select>
        </label>
        {workBlock.length === 0 && !busy && prospected && (
          <p class="small act-note work-estimate" title="If nothing goes wrong: storms, quakes, breakdowns and creatures cost time">
            {estimateLine(workEstimate(session.state, session.world, dep.key, haulTarget > 0 ? haulTarget : Infinity))}
          </p>
        )}
        {workBlock.length > 0 ? (
          <p class="danger small act-note">{workBlock[0]}</p>
        ) : (
          <p class="muted small act-note">
            {wet
              ? "The crew launches the boat, prospects, dredges and hauls loads home until the deposit is worked out or the hold is full."
              : "The crew deploys the rover, prospects, drills and hauls loads home until the deposit is worked out or the hold is full."}
          </p>
        )}
      </div>
      <div class="manual-label">Or do it by hand</div>

      {!prospected ? (
        <>
          <ul class="blockers">{prospectBlockers.map((b) => <li key={b}>{b}</li>)}</ul>
          <div class="btn-row dep-actions">
            {rover && !wrong && !atSite && (
              <button class="btn" disabled={busy} onClick={drive}>
                {vehicle === "boat" ? "Sail there" : "Drive there"}
              </button>
            )}
            <button
              class="btn"
              disabled={busy || prospectBlockers.length > 0}
              onClick={() => void runProspect()}
            >
              Prospect ({formatDuration(prospectMinutes)})
            </button>
          </div>
        </>
      ) : (
        <>
          <ul class="blockers">{drillBlockers.map((b) => <li key={b}>{b}</li>)}</ul>
          <div class="btn-row dep-actions">
            {rover && !wrong && !atSite && (
              <button class="btn" disabled={busy} onClick={drive}>
                {vehicle === "boat" ? "Sail there" : "Drive there"}
              </button>
            )}
            <button class="btn" disabled={busy || drillBlockers.length > 0} onClick={() => void runDrill(Infinity)}>
              {dredge} until full
            </button>
            <button class="btn" disabled={busy || drillBlockers.length > 0} onClick={() => void runDrill(4)}>
              {dredge} 4 h
            </button>
          </div>
          {drillBlockers.length === 0 && (
            <p class="muted small act-note">
              Full run: about {tonnes(rate * hoursFull)} in {formatDuration((hoursFull * HOUR + setupMin) * SHIFT_FACTOR)}. 4 h
              of drilling: about {tonnes(rate * hours4)} in {formatDuration((hours4 * HOUR + setupMin) * SHIFT_FACTOR)}.
              {!isSite && ` Includes ${formatDuration(DRILL_SETUP_MINUTES * SHIFT_FACTOR)} rig setup, once per site.`} Times
              include crew rest between shifts.
            </p>
          )}
        </>
      )}
    </Section>
  );
}
