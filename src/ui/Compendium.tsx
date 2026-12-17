/**
 * The compendium: every collectible in the game, found or not. Found entries show where and when;
 * unfound ones are silhouettes with just enough of a hint to go looking.
 */
import { useState } from "preact/hooks";
import { COMMODITIES } from "../data/commodities";
import { SEAS } from "../data/seas";
import { FLORA, MINERAL_SPECIMENS, type Rarity } from "../data/catalog";
import { CREATURES } from "../data/creatures";
import { COMPENDIUM_MINERALS, compendiumKey, compendiumTotals, formatDate, type CompendiumRecord } from "../sim";
import { CompIcon, useSpriteIndex } from "./compendiumSprites";
import { RarityLegend } from "./rarity";
import type { GameSession } from "./session";

type Tab = "flora" | "fauna" | "minerals" | "artifacts";

const TEMPERAMENT_HINT = { skittish: "runs from the rover", docile: "pays the rover no mind", territorial: "defends its patch", hostile: "hunts the rover" } as const;

const RARITY: Record<Rarity, string> = { 1: "common", 2: "uncommon", 3: "rare" };
const CLIMATE_HINT = { cold: "cold worlds", temperate: "temperate worlds", warm: "warm worlds" } as const;

interface Card {
  key: string;
  name: string;
  color: string;
  blurb: string;
  hint: string;
  rarity?: Rarity;
}

export function Compendium({ session, onClose }: { session: GameSession; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("flora");
  const state = session.state;
  const found = state.compendium ?? {};
  const totals = compendiumTotals(state);

  const floraCard = (f: (typeof FLORA)[number]): Card => ({
    key: compendiumKey("flora", f.id),
    name: f.name,
    color: f.color,
    blurb: f.blurb,
    hint: f.floating
      ? "Drifts in the atmosphere of a gas or ice giant; only a probe can bring one up"
      : f.seas
        ? `Lives in seas of ${f.seas.map((s) => SEAS[s].liquid).join(" and ")}; the amphibious rover can sample it`
        : `Grows on ${f.climates.map((c) => CLIMATE_HINT[c]).join(" and ")}`,
    rarity: f.rarity,
  });
  const flora: Card[] = FLORA.filter((f) => !f.floating).map(floraCard);
  const floating: Card[] = FLORA.filter((f) => f.floating).map(floraCard);
  // Creatures (AW-215): land and sea, and the Badlands' apex predators.
  const creatureCard = (c: (typeof CREATURES)[number]): Card => ({
    key: compendiumKey("fauna", c.id),
    name: c.name,
    color: c.color,
    blurb: c.blurb,
    hint: `${c.badlands ? "Only on Badlands worlds" : c.aquatic ? `In the seas of ${c.climates.map((k) => CLIMATE_HINT[k]).join(" and ")}; the amphibious rover meets it on the water` : `Roams ${c.climates.map((k) => CLIMATE_HINT[k]).join(" and ")}`}; ${TEMPERAMENT_HINT[c.temperament]}`,
    rarity: c.rarity,
  });
  const landFauna: Card[] = CREATURES.filter((c) => !c.aquatic && !c.badlands).map(creatureCard);
  const seaFauna: Card[] = CREATURES.filter((c) => c.aquatic).map(creatureCard);
  const badFauna: Card[] = CREATURES.filter((c) => c.badlands).map(creatureCard);
  const ores: Card[] = COMPENDIUM_MINERALS.map((id) => ({
    key: compendiumKey("mineral", id),
    name: COMMODITIES[id].name,
    color: COMMODITIES[id].color,
    blurb: COMMODITIES[id].blurb,
    hint: "Drill any deposit of it",
  }));
  const gems: Card[] = MINERAL_SPECIMENS.map((g) => ({
    key: compendiumKey("gem", g.id),
    name: g.name,
    color: g.color,
    blurb: g.blurb,
    hint: `Sometimes found while drilling ${COMMODITIES[g.host].name.toLowerCase()}`,
    rarity: g.rarity,
  }));

  return (
    <div class="overlay" onClick={onClose}>
      <div class="compendium" onClick={(e) => e.stopPropagation()}>
        <div class="journal-head">
          <h2>Compendium</h2>
          <span class="muted">
            {totals.all.found} / {totals.all.total} cataloged
          </span>
          <button class="btn" onClick={onClose}>
            Close
          </button>
        </div>
        <div class="bar comp-total">
          <span style={{ width: `${(100 * totals.all.found) / totals.all.total}%` }} />
        </div>
        <div class="chips">
          <button class={`chip ${tab === "flora" ? "" : "off"}`} onClick={() => setTab("flora")}>
            Flora {totals.flora.found}/{totals.flora.total}
          </button>
          <button class={`chip ${tab === "fauna" ? "" : "off"}`} onClick={() => setTab("fauna")}>
            Fauna {totals.fauna.found}/{totals.fauna.total}
          </button>
          <button class={`chip ${tab === "minerals" ? "" : "off"}`} onClick={() => setTab("minerals")}>
            Minerals {totals.mineral.found + totals.gem.found}/{totals.mineral.total + totals.gem.total}
          </button>
          <button class={`chip ${tab === "artifacts" ? "" : "off"}`} onClick={() => setTab("artifacts")}>
            Artifacts
          </button>
          {tab !== "artifacts" && (
            <span class="comp-legend">
              <RarityLegend />
            </span>
          )}
        </div>
        <div class="comp-body">
          {tab === "flora" && (
            <>
              <Grid cards={flora} found={found} />
              {floating.length > 0 && (
                <>
                  <h3>Floating life (giant atmospheres)</h3>
                  <Grid cards={floating} found={found} />
                </>
              )}
            </>
          )}
          {tab === "fauna" && (
            <>
              <Grid cards={landFauna} found={found} />
              <h3>Sea life</h3>
              <Grid cards={seaFauna} found={found} />
              <h3>Badlands</h3>
              <Grid cards={badFauna} found={found} />
            </>
          )}
          {tab === "minerals" && (
            <>
              <h3>Ores</h3>
              <Grid cards={ores} found={found} />
              <h3>Specimens</h3>
              <Grid cards={gems} found={found} />
            </>
          )}
          {tab === "artifacts" && (
            <p class="muted">
              Ruins and derelicts haven't been found in the Verge yet. When they are, what you recover will be cataloged here.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function Grid({ cards, found }: { cards: Card[]; found: Record<string, CompendiumRecord> }) {
  const sprites = useSpriteIndex();
  return (
    <div class="comp-grid">
      {cards.map((c) => {
        const rec = found[c.key];
        return rec ? (
          <div key={c.key} class={`comp-card found ${c.rarity ? `rar${c.rarity}` : ""} ${sprites?.sprites[c.key] ? "has-sprite" : ""}`} title={c.blurb}>
            <CompIcon index={sprites} entryKey={c.key} color={c.color} found />
            <div class="comp-text">
              <div class="comp-name">{c.name}</div>
              {c.rarity && <div class={`comp-rarity r${c.rarity}`}>{RARITY[c.rarity]}</div>}
              <div class="comp-blurb">{c.blurb}</div>
              <div class="comp-where muted">
                {rec.where} · {formatDate(rec.t)}
              </div>
            </div>
          </div>
        ) : (
          <div key={c.key} class={`comp-card unknown ${c.rarity ? `rar${c.rarity}` : ""} ${sprites?.sprites[c.key] ? "has-sprite" : ""}`}>
            <CompIcon index={sprites} entryKey={c.key} color={c.color} found={false} />
            <div class="comp-text">
              <div class="comp-name">???</div>
              {c.rarity && <div class={`comp-rarity r${c.rarity}`}>{RARITY[c.rarity]}</div>}
              <div class="comp-where muted">{c.hint}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
