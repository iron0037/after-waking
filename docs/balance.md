# Balance (AW-37) **[DECIDED 2026-10-23, first pass]**

## Principles (from the user)

1. **Even challenge.** Many games are hard early and trivial later. Ours should stay challenging, with places to explore that are as hard or harder once you're established.
2. **Nothing spirals.** Inexperienced players shouldn't get trapped by compounding problems (no money → no fuel → angry crew → …). There is always a way back on your feet. It may be slow or expensive, but it always exists.
3. **Features don't inflate.** Every new reward (crew levels, perks, upgrades) is measured against the economy before it ships.
4. **Mining is generally profitable, and investments pay off.** Values are realistic first, flexed for fun.

## How we measure

- `BALANCE=1 npx vitest run tests/career.test.ts` runs 60-trip careers on 6 seeds for two profiles. It reports results in buckets of 10 trips: days, revenue, costs and profit per trip; profit per 100 days; % profitable; worst trip; credits; loan; crew level; rescues. It also counts careers that ended broke and deep in debt.
  - **Competent:** picks the best systems, surveys, and buys the standard upgrades.
  - **Novice:** picks systems at random, takes the chart's default region, never surveys, buys the obvious upgrades, and calls for rescue when stranded.
- `BALANCE=1 npx vitest run tests/balance.test.ts`: 15-trip strategy comparison (bare / survey / upgrades / both) on 12 seeds.

## Targets

| Measure | Target |
|---|---|
| Days per trip | 30–90 |
| Competent profit per trip, first 10 trips | about 8–14k cr, roughly 80% of trips profitable |
| Novice profit per trip, early | positive (about 3–9k cr), at least 65% profitable |
| Careers ending broke and in deep debt | none |
| Growth in profit per 100 days, late vs early (competent) | ideally ≤ 2×, with the rest absorbed by future money sinks |
| Upgrades | clearly beat not investing over 15+ trips |

## Before → after (60-trip careers, 6 seeds)

| | Before | After |
|---|---|---|
| Days per trip | 20–24 | 27–32 |
| Competent profit per trip, first 10 trips | 36.4k cr | 9.9k cr |
| Competent profit per 100 days, early → late | 147k → 217k cr | 27k → 59k cr |
| Competent credits after 60 trips | 2.3M cr | 0.66M cr |
| Competent trips profitable, early | 95% | 80% |
| Novice profit per trip, early | 16k cr (with the realistic novice) | 8.7k cr |
| Novice trips profitable | about 68% | 70–80% across the whole career |
| Careers ending broke | 0 (but 1 of 6 soft-locked at home in an intermediate run) | 0 |

The 15-trip strategy report now shows the investment payoff clearly. Late-trip profit per trip:
- Bare play: about 1k cr. Nearby deposits get worked out, so a captain who never invests stalls.
- Surveys only: about 5.7k cr.
- Upgrades only: about 8.4k cr.
- Surveys and upgrades: about 11.1k cr.

## What changed

- **Ore prices halved, markets thinner.** `basePrice` ×0.5 and `marketDepthT` ×0.6 in `src/data/commodities.ts`. Big lots now depress prices more.
- **Fold-drive refit** (replaces "recharge"):
  - Folding damages the drive, and engineers must scrub it: 4 days + 1.5 per ly (`foldRefitMinutes`).
  - The engineer's level shortens it (−4% per level). The navigator's old recharge bonus became −2% flight time per level.
  - At the Intrepid, yard crews rush it for 400 cr per day saved.
  - The return refit happens at home, so it naturally lengthens the time between trips.
- **Equipment upkeep.** Installed upgrades cost 0.06% of their price per day, paid at the Intrepid with wages. A bigger, better ship costs more to run, which flattens the late curve.
- **Bulk Seller** reduces price impact by 30% (was 50%), because it rewarded the biggest haulers most.
- **Parallel yard work.**
  - Installs (one bay; they queue) and Lyceum courses no longer stop the clock. They run while you do other things.
  - The ship leaves when the longest item is done: the refit, the last install, or the last course.
- **Ways back from a bad run:**
  - **Hardship grace.** Once a year, an installment you can't cover is deferred for a 3% fee instead of counting as missed with a 10% penalty.
  - **Lifeline fuel.** The Exchange always tops the tanks up to 20 units on credit, even past the note's limit. This fixed a soft-lock seen in testing.
  - **Standing survey work.** Helm always has a survey contract on the board that needs no mining, paying the fuel cost ×1.5 + 2,000 cr.
  - **Distress call** (AW-99) and **fuel on credit** (AW-104), from earlier.
  - **Helm's Small Operators' Fund** (`src/sim/helm.ts`). Helm wants many small captains flying, so it props up struggling ones:
    - **Who qualifies:** net worth under 60k cr.
    - **When it steps in:** after 2 losing trips in a row (measured by net worth from departure to docking), or when you dock unable to cover wages and upkeep.
    - **What it gives:** a month of wages and upkeep, a full tank and an immediate refit. It also pays a small operator's first distress call.
    - **The catch:**
      - Each assist adds a Helm survey to fly within 150 days, paying only its costs.
      - Skipping it means Helm shuns you for 2 years.
      - Help is capped at 2 assists a year.
    - **Effect in the career report:**
      - Novice missed loan payments fell from 4 to 2 on average, and their debt runs lower.
      - The competent captain is barely affected; their early-to-late growth fell to about 1.8×.
  - **Exchange insurance** is deferred to combat (M3), when there are real losses to insure.

## Frontier pass **[DECIDED 2026-10-25]** (playtest 8)

The user found no reason to leave the safe, nearby worlds, so the first scouts' work now shows.

| Where | Deposit tonnage | Deposits already worked out |
|---|---|---|
| Home worlds | 0.9× | 20% |
| Charted worlds | 1.0× | 10% |
| Past the charted stars | 1.25×, plus 5% per ly beyond 6 ly (capped at 1.8×) | none |

- **Positions stay put.** Worked-out deposits are removed after placement, so positions, ids and plant sites never move.
- **Bulk deliveries** now pay a 35 cr/t haulage fee on top of the goods' value.
- **New gear:**
  - cargo pods: +150 t after the expanded hold, 48k cr,
  - a reactor fast charger: 2× charge rate (rover and boat),
  - uprated drive motors: 25% faster,
  - and the probe bay now includes one probe (since AW-342 it arrives full, 3 probes, at 25k).

**Career report after the pass** (6 seeds, 60 trips):

| | Early profit per trip | Late profit per trip | Early trips profitable |
|---|---|---|---|
| Competent | about 6.7k cr | about 13k cr | 70% |
| Novice | about 6.6k cr | about 10k cr | 70% |

- Growth comes from ranging out. The competent captain's profit per 100 days rises about 2.7×, a bit more than before, because the frontier rewards those who invest in range and landing ratings.
- No careers went broke and the novice crew stayed.
- An intermediate tuning (home 0.6× and 40% worked out) caused a novice spiral: debt over 100k cr and four crew quitting. It was rejected.

## Still open

- **Late-game money needs somewhere to go.** A competent captain ends 60 trips with about 0.66M cr. The real sinks are ship classes (AW-103), research (AW-15), outposts (M4) and, eventually, the Intrepid's own fold. Until they exist, late-game wealth is expected.
- **Hard content later on.** Worlds farther out should be richer but harsher (environment ratings, hostile life, combat in M3), so an established captain still has frontier challenges. Generation currently doesn't scale richness with distance. Changing that would alter existing worlds, so it waits for a save-version bump or new regions.
- **Crew sentiment (AW-100)** adds another spiral risk: unpaid wages leading to unhappy crew who quit. It needs its own way back, such as crew accepting deferred wages for a while and loyalty buffering bad stretches.
- **The bot doesn't take contracts or prepay the loan,** so real players have more income and more options than the bot shows.

## The slower clock (2026-10-25, AW-142)
Trips were about 29 days, the bottom of the 1-3 month target, so a few dozen trips was only three years. Work now takes longer and days cost less:

| Change | Before | After |
|---|---|---|
| Extraction pace (`DRILL_PACE`) | 1 | 0.35 (rover energy per hour scaled to match, so energy per tonne is unchanged) |
| Prospecting / drill setup / sampling | 2 h / 3 h / 1 h | 3 h / 5 h / 1.5 h |
| Fold refit | 4 d + 1.5 d per ly | 6 d + 2.25 d per ly (rush 300 cr/day) |
| Wages (base) | 30 cr/day | 15 cr/day; signing fee 30 days' wages, Helm stipend 60 days |
| Equipment upkeep | 0.06% of price per day | 0.03% |
| Exchange note | 2,500 every 60 days at 6% a year | 2,500 every 120 days at 3% (old saves migrated; Note Restructuring cuts a third) |
| Contract deadlines / posting | 90-180 days, every 15-30 days | doubled |
| Sentiment drift, long-haul threshold | per day | halved / doubled |
| Market gluts recover | 3% a day | 1.5% a day |
| Hiring hall turnover | 30 days | 60 days |

Career report: trips now average 45-50 days; money per trip about where it was; no broke careers in either profile. The bot's "worth the wages" threshold dropped from 60 to 30 cr/h with the wages.

## The bot plays like a captain: Helm's ask and Auto-explore (AW-220, 2026-11-03)

A novice career on seed 42 ended with 11k credits and the note grown to 87k. A 30-seed census found 5 of 30 novice and 3 of 30 competent careers broke. Two bot habits caused it, not the economy:

- **Helm's ask.** After the Small Operators' Fund steps in, Helm asks for a survey in return. The bot never flew it, so Helm shunned it for two years after every assist and the safety net disappeared. The bot now flies the asked-for survey first and hands in any ready contract at docking.
- **Auto-explore.** On sparse worlds the bot hopped randomly a few times, found nothing worth drilling and lifted off with an empty hold (seed 10 came home empty on most trips). The bot now presses Auto-explore once a landing when nothing is in sight, as a player would.

| 30-seed census, 60 trips, Normal settings | Broke (no cash, note over 60k) | Net worth below zero | Median net worth |
|---|---|---|---|
| Novice, before | 5 | 9 | 115k |
| Novice, after | 0 | 0 | 689k |
| Competent, before | 3 | 5 | 345k |
| Competent, after | 0 | 0 | 769k |

The career report's baseline moved with it. Competent careers now end around 840k (was 393k) and novices around 633k (was 196k), with trips of 50-75 days. The old bot underplayed: a captain who sweeps regions earns roughly twice what the reports used to show. Reward tuning done against the old numbers should be re-checked against these (AW-224).

## The home stars are picked over (AW-227, 2026-11-06)

Playtest: once you know how, there's little reason to leave the Meadow's system, with plenty of seams and no pirates. World generation 7 has the first scouts work out more of the home systems' seams. Other charted stars and the frontier are unchanged. Games in progress keep their generation.

| Deposits per region (hidden layer excluded) | Scarce | Normal | Plentiful |
|---|---|---|---|
| Home, before | 2.6 | 4.3 (Meadow 3.8) | 6.3 |
| Home, generation 7 | 1.3 | 2.1 (Meadow 2.3) | 3.1 |
| Charted (unchanged) | 3.5 | 5.6 | 8.2 |
| Uncharted (unchanged) | 3.7 | 5.9 | 8.8 |

The user first asked for about one per region at home, with the charted stars thinned too.

| Variant (home / charted per region) | Broke, novice | Broke, competent | Census |
|---|---|---|---|
| 1 / 2.6 | 7 of 30 | 5 of 30 | 30 seeds |
| 1 / 4.4 | 2 of 20 | 1 of 20 | 20 seeds |
| 2 / unchanged (chosen) | 0 of 20 | 1 of 20 | 20 seeds |

At one per region the starter drill can't reach most charted seams (only the home worlds are kept shallow), so a captain short on fuel and cash cycled empty home systems.

The chosen variant cuts the median 60-trip net worth from 689k to 506k (novice) and from 769k to 663k (competent). The one broke career is seed 10, the worst map in every census so far.

## Ship classes (AW-103, 2026-11-06)
Competent bot, 4 seeds (42, 7, 2026, 11), 60 trips, flying for the hull's own clan (so it starts Friendly). It buys the hull once it can keep a 12k cushion, moves across, sells the freighter, and rebuys its Mk I gear on the new hull. The control is the same clan without a new hull. Rates are measured from the trip the hull was bought. Net worth counts the new hull at resale.

| Hull | Bought at trip | Net / 100 days, control → hull | Net worth at 60, control → hull | t / trip | days / trip | raids |
|---|---|---|---|---|---|---|
| First-rate | 14–23 | 23.7k → 27.8k (+18%) | 673k → 830k | 286 → 317 | 54 → 64 | 25 → 27 |
| Bulker | 17–27 | 21.8k → 30.7k (+41%) | 710k → 1,017k | 293 → 570 | 58 → 75 | 21 → 29 |
| Merchantman (then the galleon) | 28–43 | 21.6k → 27.8k (+29%) | 684k → 899k | 289 → 582 | 61 → 94 | 24 → 18 |
| Corsair | 18–27 | 22.7k → 23.2k (+2%) | 680k → 676k | 287 → 273 | 56 → 64 | 22 → 14 |
| Destroyer | 23–34 | 21.5k → 19.7k (−8%) | 666k → 495k | 285 → 200 | 59 → 50 | 22 → 13 |
| Listener | 17–26 | 24.5k → 21.0k (−14%) | 706k → 552k | 292 → 235 | 58 → 54 | 25 → 22 |
| Scout | 15–31 | 21.4k → 1.0k | 617k → 146k | 282 → 78 | 58 → 51 | 22 → 20 |

The bot is a miner, so this measures each hull as a mining ship. The haulers win, the Corsair breaks even, and the specialist hulls lose because the bot doesn't use what they're for (combat income, the Awaken trail, specimens and survey work). The Destroyer waits on pirate-hunting work (AW-229). The Scout can't pay its way as a miner; a captain who buys one should keep the freighter berthed for hauling. No hull run went broke.

## Outposts (AW-23, 2026-11-11)
Career report (6 seeds, 60 trips), with outpost placement only against the full outpost rules (Helm's raid cut, happy-crew goodwill, the Freebooter fight penalty):

| Profile | Credits at trip 60, before → after | Broke |
|---|---|---|
| Competent | 653k → 654k | 0/6 → 0/6 |
| Novice | 470k → 462k | 0/6 → 0/6 |

The bot never lands at outposts, buys from them or signs their jobs, so this measures only the side effects. The outpost jobs pay 1.4× an Intrepid job for bigger loads and shorter deadlines (cut from 1.8× before release). Passenger runs pay about 140 cr a passenger plus 350 cr per light-year. Both need playtesting.

## Battle damage after the fight (AW-263, 2026-11-18)
Career report (6 seeds, 60 trips), with damaged drives making burns and folds slower and thirstier, dead drives limping home or calling a tow, and damaged sensors slowing scans:

| Profile | Credits at trip 60 (last report → now) | Broke |
|---|---|---|
| Competent | 654k → 687k | 0/6 |
| Novice | 462k → 560k | 0/6 |

The rise isn't from the damage rules, which only cost time and fuel. It's the changes since the last report: probe jobs now count earlier dives (AW-248), hops count as arriving at outposts (AW-260), and so on. The bot repairs at every docking, so it rarely carries damage between trips. What matters here is that no career spirals: the damage rules bite a captain who keeps flying hurt, not one who goes home to repair.

## Difficulty presets (AW-313, 2026-12-11)
Run with `BALANCE=1 PRESET=<rank> npx vitest run tests/career.test.ts`. The numbers are 60 trips on 6 seeds. Each cell gives credits at the end, profit per trip over trips 51–60, and careers that ended broke.

| Rank | Competent | Novice | Quits by trip 60 (competent / novice) |
|---|---|---|---|
| Ensign | 1,076k · 19.4k · 0/6 | 994k · 15.1k · 0/6 | 0 / 0 |
| Lieutenant | 900k · 16.1k · 0/6 | 786k · 14.2k · 0/6 | 0.5 / 0.7 |
| Commander | 691k · 12.3k · 0/6 | 550k · 8.7k · 0/6 | 0 / 1.5 |
| Captain | 654k · 13.5k · 0/6 | 432k · 3.7k · 0/6 | 22.5 / 62.3 |
| Admiral | 81k · −0.5k · 1/6 | 35k · −1.9k · 1/6 | 41.3 / 73.5 |

- **The ranks are in the right order.** Ensign through Captain never spiral.
- **Captain's cost is the crew, not the money.** Limited reliability churns the bot's officers, because the bot never takes shore leave for morale.
- **Admiral collapses late.** With scarce ore, the bot mines out its worlds, and from about trip 40 each trip loses money while the loan climbs back. A real captain has contracts, specimens and relics that the bot ignores, but this is the rank to watch in playtests.

## Officer XP: every station at about the same pace (AW-349, 2026-12-12)

**The goal (from the user):** in normal play every officer levels at roughly the same rate. A captain who hyperfocuses on one activity will see the levels spread, and that's expected.

**Measuring.** The career report now prints the XP taught per station over a 60-trip career (`state.stats.xpEarned`: before perks, talents and clan affinity). The bot is a pure miner, so it shows only part of normal play. It takes no contracts, pays raiders off instead of fighting, scans little (it flies charted stars) and doesn't sample, probe or capture. Comms in particular reads near zero for the bot.

**Before** (competent bot, average of 6 seeds):

| Station | XP | Where it came from |
| --- | --- | --- |
| Captain | 3,617 | sales |
| Navigation | 3,016 | folds, burns |
| Engineering | 3,176 | 2,610 from drilling incidents, 561 from rig setup; nothing from the drilling itself |
| Medical | 1,820 | 1,566 from incidents |
| Science | 1,218 | slowest |
| Comms | ~0 | contracts only |

**Changes:**
- **Engineering:** 0.08 XP per drill hour (a career drills about 27,000 hours). Rig setup drops 3 → 2 and incidents drop 10 → 3, so the total stays where it was but now comes mostly from running the rig.
- **Science:** station rate 0.45 → 0.65.

**After** (competent bot): captain 3,504, navigation 3,017, engineering 3,191 (about 2,170 from drilling hours), medical 1,811, science 1,744, comms ~0.

**Normal play on top of the bot's**, estimated per trip:
- about 4 scans: +21 science;
- 3 samples: +15 medical, +4 science;
- one contract: +33 comms.

That puts science, medical and comms near 2,500–3,000 over 60 trips, beside navigation and engineering. Officers' levels also follow `xpForLevel` and their own perks, talents and clan affinity; none of that changed.
