/**
 * The outpost the ship is landed beside (AW-23): who runs it, fuel, its little shop, the trading post's
 * counter, and at a pirate's den, the Corsair. The rules are in src/sim/outpostservices.ts.
 *
 * The services live on the outpost's own full-screen hub (AW-256, src/ui/screens/OutpostHub.tsx); the
 * surface panel shows only a summary, and the action rail has "Enter".
 */
import { EquipIcon } from "../../EquipIcon";
import { COMMODITIES, CONC_IDS, GAS_IDS, ORE_IDS, type CommodityId } from "../../../data/commodities";
import { CLAN_NAMES } from "../../../data/ship";
import { useState } from "preact/hooks";
import { UPGRADE_CATEGORY_NAMES, type UpgradeCategory } from "../../../data/ship";
import { ContractCard, Trend, YARD_FILTERS, type YardFilter } from "../Hub";
import { damageSummary } from "../../format";
import {
  buyOutpostFuel,
  hasLead,
  storyVenueHere,
  hearTheStory,
  infamy,
  LEAD_ORDER,
  storyBlockers,
  STORY_PRICE,
  TRAIL_OPENS_AT,
  trailHint,
  trailPlaces,
  FENCE_SPECIMEN_RATE,
  fenceSpecimenQuote,
  fenceSpecimens,
  NEW_SPECIES_BONUS,
  specimenHolds,
  specimenUnitPrice,
  cargoTonnes,
  crewBonuses,
  reservedCargo,
  sellableTonnes,
  sellHoldAtOutpost,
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
import { RecruitCard, Roster } from "../../Crew";
import type { GameSession } from "../../session";

/**
 * The outpost's own board, laid out as the Intrepid's Jobs tab (AW-301): the contracts you hold (handed in here or
 * elsewhere), then the work posted here.
 */
export function OutpostJobs({ session, outpostId }: { session: GameSession; outpostId: string }) {
  const { state, world } = session;
  const all = state.contracts ?? [];
  const active = all.filter((c) => c.status === "active");
  const offered = all.filter((c) => c.status === "offered" && c.postedAt === outpostId);
  return (
    <div class="hub-jobs">
      {storyVenueHere(state, world) && <HarrowPanel session={session} />}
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

/**
 * The fence's specimen counter (AW-308): live specimens at a share of the Lyceum's price. They reach the Lyceum by a
 * back door, so the species is cataloged, but nobody pays the first-specimen bonus.
 */
function FenceSpecimens({ session }: { session: GameSession }) {
  const { state, world } = session;
  const holds = specimenHolds(state);
  const rows = Object.entries(state.ship.specimens ?? {})
    .filter(([, n]) => n > 0)
    .map(([key, count]) => {
      const [bodyId = "", ...rest] = key.split("|");
      let bodyName = bodyId;
      try {
        bodyName = world.body(bodyId).body.name;
      } catch {
        /* unknown body: show the raw id */
      }
      const species = rest.join("|");
      return {
        key,
        species,
        bodyName,
        count,
        reserved: !!holds.get(key)?.contract,
        isNew: !state.catalogedSpecies.includes(species),
        unit: Math.round(specimenUnitPrice(state, key) * FENCE_SPECIMEN_RATE),
        rack: fenceSpecimenQuote(state, [key]).total,
      };
    })
    .sort((a, b) => a.bodyName.localeCompare(b.bodyName) || a.species.localeCompare(b.species));
  if (rows.length === 0) return null;
  const quote = fenceSpecimenQuote(state);
  return (
    <section class="panel hub-wide">
      <div class="hub-section-head">
        <h2>Specimens</h2>
        <span class="muted">{Math.round(FENCE_SPECIMEN_RATE * 100)}% of the Lyceum's price</span>
      </div>
      <p class="muted small">
        The den's buyers sell them on to the Lyceum through people who don't ask, so each species still goes into the Lyceum's catalog and counts
        toward research. Nobody pays the {cr(NEW_SPECIES_BONUS)} first-specimen bonus, though, here or later.
      </p>
      <table class="data">
        <thead>
          <tr>
            <th>Species</th>
            <th>Collected on</th>
            <th class="num">Count</th>
            <th class="num">Each</th>
            <th />
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>{r.species}</td>
              <td>{r.bodyName}</td>
              <td class="num">{r.count}</td>
              <td class="num">{cr(r.unit)}</td>
              <td>
                {r.reserved ? (
                  <span class="tag good">Kept for contract</span>
                ) : r.isNew ? (
                  <span class="tag danger" title={`The Lyceum would pay ${cr(NEW_SPECIES_BONUS)} extra for the first of this species. Selling it here forfeits that.`}>
                    new species: no bonus here
                  </span>
                ) : null}
              </td>
              <td class="num">
                {!r.reserved && (
                  <button class="btn" onClick={() => session.act((s, w) => fenceSpecimens(s, w, [r.key]))}>
                    Sell {cr(r.rack)}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div class="hub-actions">
        <button class="btn primary" disabled={quote.count === 0} onClick={() => session.act((s, w) => fenceSpecimens(s, w))}>
          Sell all{quote.count > 0 ? ` ${cr(quote.total)}` : ""}
        </button>
        <span class="muted small">Specimens kept for contracts and tracked research stay aboard.</span>
      </div>
    </section>
  );
}

/**
 * Harrow's Reserve (AW-297): the pirate ending's trail, told at a den's bar. Hidden until the captain has half the name
 * it takes; then the old hands' terms, the story, and each lead found, with where the next one points.
 */
function HarrowPanel({ session }: { session: GameSession }) {
  const { state, world } = session;
  if (!trailPlaces(world)) return null;
  const heard = hasLead(state, "story");
  const name = infamy(state);
  if (!heard && name < TRAIL_OPENS_AT / 2) return null;
  const why = storyBlockers(state, world);
  const leads = (state.infamy?.leads ?? []).slice().sort((a, b) => LEAD_ORDER.indexOf(a.id) - LEAD_ORDER.indexOf(b.id));
  const lines = state.journal.filter((j) => j.kind === "discovery" && j.text.startsWith("Harrow's Reserve: ")).map((j) => j.text.slice("Harrow's Reserve: ".length));
  const hint = trailHint(state, world);
  return (
    <section class="panel harrow-panel">
      <div class="hub-section-head">
        <h2>Harrow's Reserve</h2>
        <span class="muted">
          {heard ? `${leads.length} of ${LEAD_ORDER.length} leads` : `Infamy ${name} of ${TRAIL_OPENS_AT}`}
        </span>
      </div>
      {!heard ? (
        <>
          <p class="small">
            The old hands at the bar trade stories about Vesna Harrow, who took the Exchange's payroll freighter in AW 9 and the first-year plicite
            reserve with it. They stop when you come near.
          </p>
          <button class="btn primary" disabled={why.length > 0} title={why[0]} onClick={() => session.act((s, w) => hearTheStory(s, w))}>
            Buy the bar a round ({cr(STORY_PRICE)})
          </button>
          {why.length > 0 && <p class="muted small">{why[0]}</p>}
        </>
      ) : (
        <>
          {lines.map((t, i) => (
            <p key={i} class="small">
              {t}
            </p>
          ))}
          {hint && <p class="small accent">Next: {hint}</p>}
        </>
      )}
    </section>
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

/**
 * An outpost's market (AW-306), laid out as the Intrepid's: a buyer's table for every ore and gas, then the fuel
 * counter. At a den it's the black market (the fence); at the Exchange's trading post, a market. Others sell fuel only.
 */
export function OutpostMarket({ session, outpost }: { session: GameSession; outpost: Outpost }) {
  const { state } = session;
  const stats = effectiveStats(state);
  const buys = outpost.clan === "exchange" || outpost.clan === "freebooters";
  const den = outpost.clan === "freebooters";
  const rate = outpostBuyRate(outpost) * crewBonuses(state).salePrice;
  const cargo = state.ship.cargo;
  const held = cargoTonnes(cargo);
  const reserved = reservedCargo(state);
  const ids = [...ORE_IDS, ...GAS_IDS, ...CONC_IDS];
  const sellable = ids.reduce((sum, id) => sum + sellableTonnes(state, id), 0);
  const estimate = ids.reduce((sum, id) => sum + sellableTonnes(state, id) * sellPrice(state.market, id) * rate, 0);
  const row = (id: CommodityId) => {
    const have = cargo[id] ?? 0;
    const aboard = have > 0.05;
    const p = sellPrice(state.market, id) * rate;
    const free = sellableTonnes(state, id);
    const kept = Math.min(have, reserved[id] ?? 0);
    return (
      <tr key={id}>
        <td>
          <span class="swatch" style={{ background: COMMODITIES[id].color }} />
          <span class="hub-name" title={COMMODITIES[id].blurb}>
            {COMMODITIES[id].name}
          </span>
        </td>
        <td class="num">
          {aboard ? tonnes(have) : <span class="muted">-</span>}
          {aboard && kept > 0.05 && <div class="accent small">{tonnes(kept)} for contract</div>}
        </td>
        <td class="num">{cr(p)}</td>
        <td class="num">
          <Trend mult={state.market.mult[id]} />
        </td>
        <td class="num">{aboard ? cr(have * p) : <span class="muted">-</span>}</td>
        <td class="num">
          <button
            class="btn"
            disabled={free <= 0.05}
            title={!aboard ? "None aboard" : free <= 0.05 ? "All of it is held for a delivery contract." : `Sell ${tonnes(free)}`}
            onClick={() => session.act((s, w) => sellAtOutpost(s, w, id, sellableTonnes(s, id)))}
          >
            Sell
          </button>
        </td>
      </tr>
    );
  };
  const concAboard = CONC_IDS.some((id) => (cargo[id] ?? 0) > 0.05);
  return (
    <div class="hub-grid">
      {buys && (
        <section class="panel hub-wide">
          <div class="hub-section-head">
            <h2>{den ? "The fence" : "Ore & gas buyers"}</h2>
            <span class="muted">
              Hold: {tonnes(held)} / {tonnes(stats.cargoCapacityT)}
            </span>
          </div>
          <p class="muted small">
            {den ? "Takes anything and asks nothing" : "Buys cargo"}, at {Math.round(outpostBuyRate(outpost) * 100)}% of the Intrepid's price.
          </p>
          <table class="data">
            <thead>
              <tr>
                <th>Commodity</th>
                <th class="num">Aboard</th>
                <th class="num">Price / t</th>
                <th class="num">vs. base</th>
                <th class="num">Hold value</th>
                <th />
              </tr>
            </thead>
            <tbody>
              <tr class="hub-subhead">
                <th colSpan={6}>Ores</th>
              </tr>
              {ORE_IDS.map(row)}
              <tr class="hub-subhead">
                <th colSpan={6}>Gases</th>
              </tr>
              {GAS_IDS.map(row)}
              {concAboard && (
                <>
                  <tr class="hub-subhead">
                    <th colSpan={6}>Concentrates</th>
                  </tr>
                  {CONC_IDS.map(row)}
                </>
              )}
            </tbody>
          </table>
          <div class="hub-actions">
            <button class="btn primary" disabled={sellable <= 0.05} onClick={() => session.act((s, w) => sellHoldAtOutpost(s, w))}>
              Sell entire hold
            </button>
            <span class="muted">
              {sellable > 0.05 ? `about ${cr(estimate)}` : held > 0.05 ? "Everything aboard is held for delivery contracts." : "The hold is empty."}
            </span>
          </div>
        </section>
      )}
      {den && <FenceSpecimens session={session} />}
      <section class="panel">
        <h2>Plicite fuel</h2>
        <OutpostFuel session={session} />
        <div class={`bar hub-fuelbar ${state.ship.fuel < stats.fuelCapacity * 0.25 ? "warn" : ""}`}>
          <span style={{ width: `${Math.min(100, (state.ship.fuel / stats.fuelCapacity) * 100)}%` }} />
        </div>
      </section>
    </div>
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
          ? "Under the counter: rover gear and ship weapons and armor from every clan's yards, at a markup and no questions about whose, and the dens' own heavy gear."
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
                      <EquipIcon id={u.id} />
                      <strong class="hub-card-name">{u.name}</strong>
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
      <Section id="den-roster" title="Your crew" level={2}>
        <Roster session={session} />
      </Section>
      <Section id="den-hall" title="Hiring hall" level={2} summary={`${recruits.length} looking for a berth`}>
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
      </Section>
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
            {!fuelOk && <span class="muted"> (under half a tank: top up before you go)</span>}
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
