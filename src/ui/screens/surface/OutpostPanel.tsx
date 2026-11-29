/**
 * The outpost the ship is landed beside (AW-23): who runs it, fuel, its little shop, the trading post's
 * counter, and at a pirate's den, the Corsair. The rules are in src/sim/outpostservices.ts.
 *
 * The services live on the outpost's own full-screen hub (AW-256, src/ui/screens/OutpostHub.tsx); the
 * surface panel shows only a summary, and the action rail has "Enter".
 */
import { COMMODITIES, type CommodityId } from "../../../data/commodities";
import { CLAN_NAMES } from "../../../data/ship";
import { useState } from "preact/hooks";
import { UPGRADE_CATEGORY_NAMES, type UpgradeCategory } from "../../../data/ship";
import { ContractCard, YARD_FILTERS, type YardFilter } from "../Hub";
import { damageSummary } from "../../format";
import {
  buyOutpostFuel,
  cargoTonnes,
  DAY,
  OUTPOST_INSTALL_DAYS,
  restAtOutpost,
  shipDamage,
  UPKEEP_RATE_PER_DAY,
  buyOutpostGear,
  currentOutpost,
  effectiveStats,
  fuelPriceFor,
  OUTPOST_TYPES,
  outpostFuelPrice,
  outpostGear,
  outpostGearBlockers,
  outpostGearPrice,
  outpostTitle,
  sellAtOutpost,
  sellPrice,
  denPoolTurnsAt,
  denRecruits,
  denRepairQuote,
  formatDuration,
  outpostBuyRate,
  repairAtDen,
  type Outpost,
} from "../../../sim";
import { cr, tonnes } from "../../format";
import { Section } from "../../Section";
import { RecruitCard } from "../../Crew";
import type { GameSession } from "../../session";

/**
 * The outpost's own board, laid out as the Intrepid's Jobs tab (AW-301): the contracts you hold (handed in here or
 * elsewhere), then the work posted here.
 */
export function OutpostJobs({ session, outpostId }: { session: GameSession; outpostId: string }) {
  const { state } = session;
  const all = state.contracts ?? [];
  const active = all.filter((c) => c.status === "active");
  const offered = all.filter((c) => c.status === "offered" && c.postedAt === outpostId);
  return (
    <div class="hub-jobs">
      <section>
        <h2>Active contracts ({active.length} / 4)</h2>
        {active.length > 0 ? (
          <div class="hub-cards hub-contracts">
            {active.map((c) => (
              <ContractCard key={c.id} session={session} c={c} />
            ))}
          </div>
        ) : (
          <p class="muted">Nothing signed. Work posted here is signed and handed in here.</p>
        )}
      </section>
      <section>
        <h2>On offer here</h2>
        {offered.length > 0 ? (
          <div class="hub-cards hub-contracts">
            {offered.map((c) => (
              <ContractCard key={c.id} session={session} c={c} />
            ))}
          </div>
        ) : (
          <p class="muted">No work on the board here right now. It fills up again every couple of months.</p>
        )}
      </section>
    </div>
  );
}

/** Fuel at the outpost's markup. */
export function OutpostFuel({ session }: { session: GameSession }) {
  const { state } = session;
  const stats = effectiveStats(state);
  const room = Math.floor(stats.fuelCapacity - state.ship.fuel);
  const fuelPrice = outpostFuelPrice(state);
  const fill = Math.min(room, Math.floor(state.credits / fuelPrice));
  return (
    <>
      <p class="small">
        {cr(fuelPrice)} a unit <span class="muted">(the Intrepid charges {cr(fuelPriceFor(state))})</span>. Tanks {Math.round(state.ship.fuel)} /{" "}
        {stats.fuelCapacity}.
      </p>
      <div class="dep-actions">
        <button
          class="btn"
          disabled={fill <= 0}
          onClick={() => session.act((s, w) => buyOutpostFuel(s, w, fill))}
          title={fill > 0 ? `${fill} units for ${cr(fill * fuelPrice)}` : room < 1 ? "Tanks are full" : "You can't afford any"}
        >
          Fill up{fill > 0 ? ` (${cr(fill * fuelPrice)})` : ""}
        </button>
        <button class="btn" disabled={Math.min(10, fill) <= 0} onClick={() => session.act((s, w) => buyOutpostFuel(s, w, 10))}>
          +10
        </button>
      </div>
    </>
  );
}

/** The Exchange's trading post: buys the hold at a discount to the Intrepid. */
export function OutpostTrade({ session, outpost }: { session: GameSession; outpost: Outpost }) {
  const { state } = session;
  const rate = outpostBuyRate(outpost);
  const cargo = (Object.entries(state.ship.cargo) as [CommodityId, number][]).filter(([, t]) => t > 0.05);
  return (
    <>
      <p class="muted small">
        {outpost.clan === "freebooters" ? "The fence takes anything and asks nothing" : "Buys cargo"}, at {Math.round(rate * 100)}% of the Intrepid's price.
      </p>
      {cargo.length === 0 ? (
        <p class="muted small">The hold is empty.</p>
      ) : (
        <ul class="outpost-list">
          {cargo.map(([id, t]) => (
            <li key={id}>
              <span>
                {COMMODITIES[id].name} <span class="muted">{tonnes(t)}, about {cr(Math.round(t * sellPrice(state.market, id) * rate))}</span>
              </span>
              <button class="btn small" onClick={() => session.act((s, w) => sellAtOutpost(s, w, id))}>
                Sell
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** A few of the clan's own fittings, fitted on the spot. */
/** What the yard filter calls a piece of outpost gear (AW-301), from why it can't be bought. */
function gearFilterOf(why: string[]): Exclude<YardFilter, "all"> | "locked" {
  if (why.length === 0) return "purchasable";
  if (why[0] === "Already fitted.") return "equipped";
  if (why[0] === "This hull can't take it.") return "incompatible";
  if (why[0]?.startsWith("Costs")) return "short";
  return "locked";
}

let outpostFilterChoice: YardFilter = "all";

/** An outpost's fittings, as the Intrepid's Shipyard shows its own (AW-301): cards by kind, with the same filter. */
export function OutpostShop({ session, outpost }: { session: GameSession; outpost: Outpost }) {
  const { state, world } = session;
  const [filter, setFilterState] = useState<YardFilter>(outpostFilterChoice);
  const setFilter = (f: YardFilter) => {
    outpostFilterChoice = f;
    setFilterState(f);
  };
  const stock = outpostGear(state, outpost);
  const why = new Map(stock.map((u) => [u.id, outpostGearBlockers(state, world, u.id)]));
  const statusOf = (id: string) => gearFilterOf(why.get(id) ?? []);
  const shown = filter === "all" ? stock : stock.filter((u) => statusOf(u.id) === filter);
  const categories = (Object.keys(UPGRADE_CATEGORY_NAMES) as UpgradeCategory[]).filter((c) => shown.some((u) => u.category === c));
  const den = outpost.clan === "freebooters";
  return (
    <section class="hub-upgrades yard-full">
      <p class="muted small hub-upkeep-note">
        {den
          ? "The black market: rover gear and ship weapons and armor from every clan's yards, at a markup and no questions about whose, and the dens' own heavy gear."
          : `A few of the ${CLAN_NAMES[outpost.clan]}'s own fittings.`}{" "}
        Fitted on the spot: {OUTPOST_INSTALL_DAYS} days, while the ship waits. Installed gear costs upkeep, as at the Intrepid.
      </p>
      <div class="yard-filter">
        <label class="small" for="outpost-filter">
          Show
        </label>
        <select id="outpost-filter" value={filter} onChange={(e) => setFilter((e.currentTarget as HTMLSelectElement).value as YardFilter)}>
          {(Object.keys(YARD_FILTERS) as YardFilter[]).map((f) => (
            <option key={f} value={f}>
              {YARD_FILTERS[f]} ({f === "all" ? stock.length : stock.filter((u) => statusOf(u.id) === f).length})
            </option>
          ))}
        </select>
      </div>
      {shown.length === 0 && <p class="muted small">Nothing here matches that filter.</p>}
      {categories.map((cat) => {
        const inCat = shown.filter((u) => u.category === cat);
        const owned = inCat.filter((u) => state.ship.upgrades.includes(u.id)).length;
        return (
          <Section key={cat} id={`outpost-yard-${cat}`} title={UPGRADE_CATEGORY_NAMES[cat]} class="hub-vendor" summary={`${owned} of ${inCat.length} installed`}>
            <div class="hub-cards">
              {inCat.map((u) => {
                const blockers = why.get(u.id) ?? [];
                const status = statusOf(u.id);
                const installed = status === "equipped";
                const price = outpostGearPrice(state, outpost, u);
                return (
                  <div key={u.id} class={`panel hub-card ${installed ? "installed" : ""}`}>
                    <div class="hub-card-head">
                      <strong>{u.name}</strong>
                      {installed ? (
                        <span class="tag good">Installed</span>
                      ) : (
                        <span class="hub-price">
                          <span class="accent">{cr(price)}</span>
                          <span class="muted small">+ {OUTPOST_INSTALL_DAYS} days to fit</span>
                        </span>
                      )}
                    </div>
                    <div class="hub-card-tags">
                      <span class="tag" title={`Made by the ${CLAN_NAMES[u.vendor]} clan`}>
                        {CLAN_NAMES[u.vendor]}
                      </span>
                      {u.denOnly && <span class="tag accent-tag">Dens only</span>}
                      {status === "incompatible" && <span class="tag danger">Doesn't fit</span>}
                    </div>
                    <div class="muted small">{u.description}</div>
                    <div class="muted small">Upkeep {cr(u.price * UPKEEP_RATE_PER_DAY)} / day</div>
                    {!installed && (
                      <button
                        class="btn"
                        disabled={blockers.length > 0}
                        title={blockers[0] ?? `Fit it for ${cr(price)}. ${OUTPOST_INSTALL_DAYS} days.`}
                        onClick={() => session.act((s, w) => buyOutpostGear(s, w, u.id))}
                      >
                        Buy and fit
                      </button>
                    )}
                    {blockers.length > 0 && status !== "equipped" && <div class="muted small">{blockers[0]}</div>}
                  </div>
                );
              })}
            </div>
          </Section>
        );
      })}
    </section>
  );
}

/** The den's yard patches battle damage while you wait, at a markup (AW-297). */
export function DenRepairs({ session }: { session: GameSession }) {
  const { state } = session;
  const q = denRepairQuote(state);
  if (!q) return null;
  return (
    <section class="panel den-repairs">
      <h2>Battle damage</h2>
      <p class="small">
        Battle damage: the den's yard will patch it for <strong>{cr(q.cost)}</strong>, in {q.days} day{q.days === 1 ? "" : "s"}.
      </p>
      <button class="btn" disabled={state.credits < q.cost} onClick={() => session.act((s, w) => repairAtDen(s, w))}>
        Patch the ship ({cr(q.cost)})
      </button>
    </section>
  );
}

/** A den's hiring hall (AW-297): Freebooters looking for a berth, no questions asked. */
export function DenHall({ session, outpost }: { session: GameSession; outpost: Outpost }) {
  const { state } = session;
  const recruits = denRecruits(state, outpost);
  return (
    <>
      <p class="muted small crew-note">
        Hands who've flown with the Freebooters, looking for a berth. The pool turns over in{" "}
        <span class="accent">{formatDuration(denPoolTurnsAt(state) - state.time)}</span>. Signing someone replaces the officer at that station.
      </p>
      {recruits.length > 0 ? (
        <div class="crew-cards">
          {recruits.map((r) => (
            <RecruitCard key={r.id} session={session} r={r} />
          ))}
        </div>
      ) : (
        <p class="muted">Nobody's looking for a berth right now.</p>
      )}
    </>
  );
}

/** The side panel's summary of the outpost beside the ship; its services are on its own screen (AW-256). */
export function OutpostPanel({ session }: { session: GameSession }) {
  const { state, world } = session;
  const o = currentOutpost(state, world);
  if (!o) return null;
  const all = state.contracts ?? [];
  const offered = all.filter((c) => c.status === "offered" && c.postedAt === o.id).length;
  const due = all.filter((c) => c.status === "active" && c.turnInAt === o.id).length;
  const jobs = [offered ? `${offered} on the board` : "", due ? `${due} to hand in` : ""].filter(Boolean).join(" · ");
  return (
    <Section id="outpost" title={o.name} summary={`${CLAN_NAMES[o.clan]} ${o.kind}${jobs ? ` · ${jobs}` : ""}`}>
      <p class="small">
        {outpostTitle(o)}, {o.population} people.
      </p>
      <p class="muted small">{OUTPOST_TYPES[o.clan].blurb}</p>
      {jobs && <p class="small accent">Jobs: {jobs}.</p>}
      <p class="muted small">Its fuel, shop and jobs are inside: Enter it from the toolbar.</p>
    </Section>
  );
}

/**
 * Leaving an outpost (AW-301), laid out as the Intrepid's Depart tab: what still needs doing before the ship goes, a
 * few days ashore for the crew, and the way back to the ship on its pad.
 */
export function OutpostDepart({ session, outpost }: { session: GameSession; outpost: Outpost }) {
  const { state } = session;
  const stats = effectiveStats(state);
  const held = cargoTonnes(state.ship.cargo);
  const fuelOk = state.ship.fuel >= stats.fuelCapacity * 0.5;
  const hurt = damageSummary(shipDamage(state));
  const refitLeft = Math.max(0, state.foldReadyAt - state.time);
  const away = Math.floor((state.time - (state.lastDockedAt ?? state.time)) / DAY);
  return (
    <div class="hub-grid">
      <section class="panel">
        <h2>Pre-departure</h2>
        <ul class="hub-checklist">
          <li class={fuelOk ? "good" : "accent"}>
            <span class="mark">{fuelOk ? "✔" : "!"}</span>
            Fuel {state.ship.fuel.toFixed(1)} / {stats.fuelCapacity}
            {!fuelOk && <span class="muted"> (under half a tank; the Fuel tab sells plicite)</span>}
          </li>
          {hurt && (
            <li class="accent">
              <span class="mark">!</span>
              Battle damage: {hurt}
              <span class="muted">{outpost.clan === "freebooters" ? " (the den's yard can patch it: Shipyard)" : " (the Intrepid's yard repairs it)"}</span>
            </li>
          )}
          <li class={held <= 0.05 ? "good" : "accent"}>
            <span class="mark">{held <= 0.05 ? "✔" : "!"}</span>
            {held <= 0.05 ? "Hold empty" : `${tonnes(held)} in the hold`}
          </li>
          <li class={refitLeft > 0 ? "accent" : "good"}>
            <span class="mark">{refitLeft > 0 ? "!" : "✔"}</span>
            {refitLeft > 0 ? `Fold drive refit: ready in ${formatDuration(refitLeft)}` : "Fold drive ready"}
          </li>
        </ul>
        <button class="btn primary big" onClick={() => session.go("surface")}>
          Back to the ship ▸
        </button>
        <p class="muted small">The ship is on its pad beside {outpost.name}. Lift off from the surface when you're ready.</p>
      </section>

      <section class="panel">
        <h2>Rest ashore</h2>
        <p class="muted small">
          Give the crew some shore leave at {outpost.name}: their spirits lift as they would aboard the Intrepid, and the long haul starts
          over. {away > 0 ? `It's been ${away} day${away === 1 ? "" : "s"} since they last had any.` : ""}
        </p>
        <div class="btn-row">
          <button class="btn" onClick={() => session.act((s, w) => restAtOutpost(s, w, 1))}>
            1 day
          </button>
          <button class="btn" onClick={() => session.act((s, w) => restAtOutpost(s, w, 7))}>
            7 days
          </button>
        </div>
      </section>
    </div>
  );
}
