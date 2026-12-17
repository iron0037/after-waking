/** Selected-body readout: orbit summary always, full environment profile once scanned. */
import { OUTPOST_TYPES, outpostTitle, type Outpost } from "../../../sim";
import { OutpostIcon } from "../../OutpostIcon";
import { Section } from "../../Section";
import { COMMODITIES, type CommodityId } from "../../../data/commodities";
import { SEAS } from "../../../data/seas";
import type { Ratings } from "../../../data/ship";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  bodyNickname,
  contractProgress,
  DAY,
  formatDuration,
  formatPressure,
  KIND_LABEL,
  NICKNAME_MAX,
  RADIATION_LABEL,
  setNickname,
  TECTONICS_LABEL,
  WEATHER_LABEL,
  type Body,
  type BodyProgress,
  type Contract,
  type GameState,
  type SystemDetail,
  lifeSigns,
} from "../../../sim";
import { pct } from "../../format";
import type { GameSession } from "../../session";
import { fmtAU } from "./util";
import { bodyColor } from "../../worldPalette";
import { groundText } from "../../../sim";

const SURFACE_LABEL = { solid: "Solid", ice: "Ice crust", liquid: "Global ocean", none: "None (gaseous)" } as const;

export function orbitSummary(detail: SystemDetail, body: Body): string {
  const period = formatDuration(body.periodDays * DAY);
  if (body.parentId) {
    const parent = detail.bodies.find((b) => b.id === body.parentId);
    return `Orbits ${parent?.name ?? "its parent"} at ${fmtAU(body.orbitAU)} AU · period ${period}`;
  }
  return `Orbits ${detail.system.name} at ${fmtAU(body.orbitAU)} AU · period ${period}`;
}

/** The captain's own name for a world, shown under the catalog name with a "Name it" control. */
function NicknameLine({ session, body }: { session: GameSession; body: Body }) {
  const current = bodyNickname(session.state, body);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!editing) return;
    input.current?.focus();
    input.current?.select();
  }, [editing]);
  const begin = () => {
    setDraft(current ?? "");
    setEditing(true);
  };
  const save = () => {
    const res = session.act((s) => setNickname(s, body.id, draft));
    if (res.ok) setEditing(false);
  };
  if (editing) {
    return (
      <div class="sys-nick-edit">
        <input
          ref={input}
          value={draft}
          maxLength={NICKNAME_MAX}
          placeholder="Name this world"
          aria-label="World nickname"
          onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") save();
            else if (e.key === "Escape") setEditing(false);
          }}
        />
        <button class="btn" onClick={save} title="Save (Enter). Leave it empty to clear your name for this world.">
          Save
        </button>
        <button class="btn" onClick={() => setEditing(false)} title="Cancel (Esc)">
          Cancel
        </button>
      </div>
    );
  }
  return (
    <div class="sys-nick-line">
      {current && <span class="muted sys-nick">{current}</span>}
      <button class="sys-nick-btn" onClick={begin} title={current ? "Rename this world" : "Give this world a name of your own"}>
        {"✎"}
        {current ? "" : " Name it"}
      </button>
    </div>
  );
}

export function BodyHeader({
  body,
  detail,
  scanned,
  session,
  onClear,
}: {
  body: Body;
  detail: SystemDetail;
  scanned: boolean;
  session: GameSession;
  /** Drop the selection (docs/ui_design.md: the filter is always shown, and can be cleared). */
  onClear?: () => void;
}) {
  return (
    <div class="sys-body-head">
      {onClear && (
        <button class="sys-clear" title="Clear the selection" aria-label="Clear the selection" onClick={onClear}>
          ✕
        </button>
      )}
      <span class="sys-swatch" style={{ background: bodyColor(body) }} />
      <div>
        {/* The name is the component's title (AW-255); the nickname line stays. */}
        <NicknameLine session={session} body={body} />
        <div class="muted small">
          {KIND_LABEL[body.kind]} · {body.radiusEarth.toFixed(2)} R⊕ {scanned && <span class="tag">scanned</span>}
          {body.easy && <span class="tag sys-calm-tag">calm</span>}
        </div>
      </div>
      <div class="sys-body-orbit muted small">{orbitSummary(detail, body)}</div>
    </div>
  );
}

/** How much of the world the player has covered, plus any active contract that points here. */
export function Exploration({
  state,
  progress,
  contracts,
  outposts = [],
}: {
  state: GameState;
  progress: BodyProgress;
  contracts: Contract[];
  /** Known clan outposts on this world (AW-23). */
  outposts?: Outpost[];
}) {
  const landed = progress.regionsVisited > 0;
  const showSurface = progress.regions > 0 && (progress.scanned || landed);
  if (!showSurface && contracts.length === 0 && outposts.length === 0) return null;
  const summary = [
    showSurface ? `${progress.regionsVisited}/${progress.regions} regions · ${Math.round(progress.explored * 100)}%` : "",
    contracts.length ? `${contracts.length} job${contracts.length === 1 ? "" : "s"}` : "",
    outposts.length ? "outpost" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Section id="sys-explore" title="Exploration" summary={summary}>
      {showSurface && (
        <dl class="kv sys-explore">
          <dt>Regions visited</dt>
          <dd class={landed ? "" : "muted"}>
            {progress.regionsVisited} / {progress.regions}
          </dd>
          <dt>Surface explored</dt>
          <dd class={landed ? "" : "muted"}>{Math.round(progress.explored * 100)}%</dd>
          <dt>Orbital survey</dt>
          <dd class={progress.surveyed ? "good" : "muted"}>{progress.surveyed ? "Done" : "Not yet"}</dd>
        </dl>
      )}
      {outposts.map((o) => (
        <div key={o.id} class="sys-contract" title={OUTPOST_TYPES[o.clan].blurb}>
          <OutpostIcon /> <b>{outpostTitle(o)}</b>
          <div class="muted small">
            {o.population} people · region {o.region + 1}. Land in that region to use it.
          </div>
        </div>
      ))}
      {contracts.map((c) => {
        const p = contractProgress(state, c);
        return (
          <div key={c.id} class="sys-contract" title={c.text}>
            <span class="sys-job">◆</span> <b>{c.title}</b>
            <div class="muted small">{p.label}</div>
          </div>
        );
      })}
    </Section>
  );
}

/**
 * The body's conditions. Red marks exactly what stops your current ship landing (with the reason on
 * hover), so a glance tells you whether a trip there is worth it.
 */
export function Environment({ body, ratings, state }: { body: Body; ratings: Ratings; state: GameState }) {
  const regionText = body.regions > 0 ? `${body.regions}` : "None";
  const over = {
    gravity: body.gravityG > ratings.maxGravityG ? `Your thrusters lift off from up to ${ratings.maxGravityG.toFixed(1)} g.` : null,
    pressure: body.pressureAtm > ratings.maxPressureAtm ? `Your hull is rated to ${ratings.maxPressureAtm} atm.` : null,
    temp:
      body.tempC > ratings.maxTempC
        ? `Your hull is rated to ${ratings.maxTempC} °C.`
        : body.tempC < ratings.minTempC
          ? `Your hull is rated down to ${ratings.minTempC} °C.`
          : null,
    surface: body.surface === "liquid" ? "No solid ground to set down on." : body.surface === "none" ? "No surface to land on." : null,
    chemistry: body.chemistry === "corrosive" && !ratings.corrosionProof ? "Needs a corrosion-proof hull." : null,
    radiation: body.radiation > ratings.maxRadiation ? `Your shielding is rated to ${RADIATION_LABEL[ratings.maxRadiation]}.` : null,
  };
  const cls = (why: string | null) => (why ? "danger" : "");
  const blocks = Object.values(over).filter(Boolean).length;
  return (
    <Section
      id="sys-env"
      title="Environment"
      summary={`${body.gravityG.toFixed(2)} g · ${Math.round(body.tempC)} °C${blocks ? ` · ${blocks} too much for this ship` : ""}`}
    >
      <dl class="kv sys-env">
        <dt>Gravity</dt>
        <dd class={cls(over.gravity)} title={over.gravity ?? undefined}>
          {body.gravityG.toFixed(2)} g
        </dd>
        <dt>Pressure</dt>
        <dd class={cls(over.pressure)} title={over.pressure ?? undefined}>
          {formatPressure(body.pressureAtm)}
        </dd>
        <dt>Temperature</dt>
        <dd class={cls(over.temp)} title={over.temp ?? undefined}>
          {Math.round(body.tempC)} °C
        </dd>
        <dt>Surface</dt>
        <dd class={cls(over.surface)} title={over.surface ?? undefined}>
          {SURFACE_LABEL[body.surface]}
        </dd>
        {body.sea && (
          <>
            <dt>Seas</dt>
            <dd>{SEAS[body.sea].liquid[0]?.toUpperCase()}{SEAS[body.sea].liquid.slice(1)}</dd>
          </>
        )}
        <dt>Chemistry</dt>
        <dd class={cls(over.chemistry)} title={over.chemistry ?? undefined}>
          {body.chemistry[0]?.toUpperCase()}
          {body.chemistry.slice(1)}
        </dd>
        <dt>Radiation</dt>
        <dd class={cls(over.radiation)} title={over.radiation ?? undefined}>
          {RADIATION_LABEL[body.radiation]}
        </dd>
        <dt>Weather</dt>
        <dd>{WEATHER_LABEL[body.weather]}</dd>
        <dt>Tectonics</dt>
        <dd>{TECTONICS_LABEL[body.tectonics]}</dd>
        {groundText(body) && (
          <>
            <dt>Ground</dt>
            <dd title="Plants take their color from their star's light; rock from the ore it holds unusually much of, for its type of world.">{groundText(body)}</dd>
          </>
        )}
        <dt>Regions</dt>
        <dd>{regionText}</dd>
        <dt>Life signs</dt>
        {(() => {
          const life = lifeSigns(state, body);
          return (
            <dd class={life.tone} title={life.title}>
              {life.label}
            </dd>
          );
        })()}
      </dl>
      {body.sea && <div class="muted small sys-sea-note">{SEAS[body.sea].note}</div>}
    </Section>
  );
}

/** What the orbital scan read of the world's minerals (AW-255: split from Environment). */
export function ResourceSignatures({ body }: { body: Body }) {
  const resources = (Object.entries(body.resources) as [CommodityId, number][]).sort((a, b) => b[1] - a[1]);
  return (
    <Section id="sys-resources" title="Resource signatures" summary={resources.length ? resources.slice(0, 3).map(([id]) => COMMODITIES[id].name).join(", ") : "none"}>
      <div class="muted small" title="Read from orbit. Faint traces may have no seam worth digging anywhere on the surface.">
        Read from orbit: faint traces may have no seam worth digging.
      </div>
      {resources.length === 0 ? (
        <div class="muted small">No mineral signatures.</div>
      ) : (
        <ul class="sys-resources">
          {resources.map(([id, abundance]) => (
            <li key={id}>
              <span class="sys-res-name">{COMMODITIES[id].name}</span>
              <div class="bar" title={`Abundance ${abundance.toFixed(2)}`}>
                <span style={{ width: `${Math.max(6, pct(abundance, 1.2))}%`, background: COMMODITIES[id].color }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
