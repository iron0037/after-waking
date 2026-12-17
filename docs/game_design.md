# Game Design — Draft 2

> Refined from `game_concepts.txt`. Your original text is kept as-is in that file.
> **[DECIDE]** = open choice. **[PROPOSED]** = my suggestion. **[CUT?]** = scope risk.

Working title **[DECIDED]**: ***After Waking***

## Design Pillars
1. **Exploration is the reward.** Every planet is a mystery box: minerals, life, ruins or danger.
2. **Knowledge is progress.** Clues, coordinates and alien statements are what unlock the story, not stat upgrades.
3. **Every choice costs fuel.** Fold costs (mass × distance) shape every decision, from a cargo run to moving the whole Intrepid.
4. **A modern interface for a classic game.** Starflight's depth, without the 1986 friction.

## Core Loop (from your draft, tightened)
1. **Prepare** at the Intrepid: refuel, outfit, hire and train crew, pick up jobs.
2. **Fold** to a star system. You arrive at the edge of the gravity well.
3. **Fly** in-system: scan bodies, handle encounters.
4. **Orbit and survey**: sensors show minerals, life, atmosphere and anomalies.
5. **Land** in the terrain vehicle: mine, capture specimens, explore ruins, survive hazards.
6. **Return** and sell cargo, specimens and **survey data**.
7. **Upgrade** the ship and crew, then push farther out.

**[PROPOSED] Selling survey data.** The Intrepid pays for habitability reports, like Starflight's "recommend for colonization." This ties the money loop straight to the main theme of finding a home.

## Secondary Loops
| Loop | Notes |
|---|---|
| **Job board** | Deliver cargo, carry passengers, scout uncharted worlds, bounties. Handcrafted story jobs are mixed in with procedural ones, so the board doesn't go stale. |
| **Combat and reputation** | Pirates, rival captains, aliens. Reputation is tracked **per clan and per alien race**, and actions affect several at once. Attacking an Exchange freighter pleases the Freebooters and angers the Exchange. |
| **Outposts** **[DECIDED, see Outposts]** | Small clan-run establishments on planet surfaces: fuel, a small shipyard, harder jobs, and passenger runs. Founding your own comes later (AW-239). |
| **Crew** **[DECIDED: humans only]** | Six stations: Captain, Science, Navigation, Engineering, Comms, Medical. Skills improve through training and use. **No androids, ever.** Alien crew become possible only after first contact with a civilization willing to serve. That makes recruiting them a real milestone, not a shop option. |

## Endings: Consolidated from Six
Six separate victory paths is too many to build well. **[PROPOSED]** structure: one main question, *where does humanity go?*, with four endings. Your other two ideas become sandbox goals that change the epilogue.

| Ending | Your original | What it takes |
|---|---|---|
| **Return** | Fly back through the wormhole | Find the anomaly, solve how to reopen it and fuel the passage. Bittersweet: home is the AIs' Earth. |
| **A New Home** **[DECIDED 2026-12-03]** | Fold the Intrepid to a habitable world; an alien intermediary grants a home | Replaces Relocate and Accord. A friendly alien species, trusted enough, names a world fit to live on and grants the technology or resources to bring the Intrepid into orbit around it. See docs/aliens.md. |
| **Infamy** **[DECIDED, built]** | (the pirate's career) | Raise Harrow's Reserve and retire rich and infamous (AW-297). |
| **Shattered Dreams** **[DECIDED 2026-12-03]** | (a bad ending) | The hostile strip-fleet reaches the Intrepid, on a playthrough with time pressure, and strips it: two million people survive, scattered across the outposts and the few ships left. See docs/aliens.md. |
| **Awaken** | The simulation twist | Assemble the clues, then confront the truth. **[DECIDED] It's true.** The meta layer is the point: the Intrepid really is inside a game. |

| Sandbox goal | Your original | Effect |
|---|---|---|
| Clan leadership | Become head of your clan | Unlocks clan resources. Changes the epilogue and possibly which endings are available. |
| Thriving outpost | Build your own outpost | Becomes an alternative destination in Relocate, or an epilogue variant. |

Epilogue slides would reflect everything you achieved.

### The Awaken clue trail (AW-25) **[DECIDED 2026-10-29]**
- **The dossier.** The Covenant keeps a dossier of evidence (`src/data/clues.ts`, `src/sim/covenant.ts`). There are seven clues:
  - **Folded plicite:** the mineral specimen. Plicite is "made to be found".
  - **Song moss:** the plant that hums at 432 Hz, an old Earth tuning standard.
  - **The fold curve:** the Covenant's recorder, carried through the fold to three different stars (AW-336), shows fold fuel fits the formula to the twelfth decimal.
  - **The missing world:** the first-year catalog lists a world the charts don't. Its orbit is empty and perfectly clean.
  - **The impossible signal:** a 432 Hz carrier repeating the Intrepid's pre-anomaly maintenance codes.
  - **The seams:** terrain that repeats hex for hex.
  - **A log from the future:** your own journal entry, dated years ahead.
- **Where clues come from:**
  - **Finds:** the two specimens, plus three perks that now work: Anomaly Theory (science, on scans), Listening Post (comms, arriving at uncharted stars) and Sixth Sense (captain, on landing).
  - **Errands** from the Covenant's listeners at the Intrepid, which pay a small stipend:
    - Carry the recorder.
    - Search a star's empty orbit.
    - Listen at an uncharted star for a day.
  - **Who gets errands, and when:** Covenant captains are offered the first errand at once. Everyone else gets it after a first clue or a few trips.
  - **The invitation (AW-337).** The first time the Covenant has an errand for a captain, a listener asks them aboard the Intrepid to take up the dossier. Yes: +15 Covenant trust (the Lyceum and Helm think a little less of you, through the clan ties). No: −25, and it's final: no errands, and later finds stay out of the dossier. Covenant captains aren't asked; the elders hand the dossier over.
  - **Leads for Covenant captains (AW-338).** The elders name the world where song moss grows and a plicite world near the Intrepid where the cores come up strange (specimens three times as often there, and half of them folded). Both show in the dossier and as "!" marks on the star map. World generation 9 makes sure song moss grows somewhere in every galaxy.
  - **The card (AW-335).** Each new clue gets a story card: what was found, what the Covenant makes of it, the errand's pay (sent by tight-beam, or counted out at the airlock for the recorder), and what's next.
- **Effects:**
  - At 3 clues, the Archive's help turns strange and the future log appears in the journal.
  - At 5 clues, the Covenant says every thread leads outward to the edge of the Verge. That is the hand-off to deep space and the Awaken finale.

### Deep space and the Return ending **[DECIDED 2026-10-29, to build]**
- **v1 as built (AW-165):**
  - **The deep location:** `state.location = { kind: "deep", pos }`, in light-years. Fold targets are ids: `deepId(pos)` = `"deep:x,y"`.
  - **Blind folds:** 60% of the drive's range and ×1.25 fuel. A fold from deep space to a star or the Intrepid gets its full range.
  - **Where you can't fold:** within 0.6 ly of a star or of the Intrepid, or beyond 40 ly from the Intrepid.
  - **Deep-field array:** 45k cr from the Lyceum, sweeping 3 ly per day-long scan with faint returns out to 1.5× that. The long-baseline array (70k cr) sweeps 5 ly; it's gated by the "Long-baseline interferometry" research (20 systems charted, 2 t xenon).
  - **Sweeps run** from deep space or from any star system.
  - **Rescue:** the tender reaches deep space and charges by the light-year.
  - **Sites so far:** the anomaly's mouth only, 16–26 ly out and at least 2 ly from any star (`src/sim/deepspace.ts`).
- **Blind folds.**
  - You can fold to an empty point in interstellar space. With no star to lock onto, a blind fold reaches only about 60% of the drive's range and costs extra plicite.
  - The drive still refits after every hop, and there's no refuelling out there, so the tanks set how far an expedition can roam.
  - Deep-space points have no gravity well, so you can fold again as soon as the drive is ready.
- **Deep-field array.**
  - An expensive scanner sweeps a radius of a few light-years, taking a day at a time.
  - Scans are stored as circles and shaded on the star map, marking what you've already searched.
  - Finds inside the radius are identified; finds a little beyond it show as faint "?" returns, like the Seam Sense readings on surfaces.
- **What's out there:**
  - **The anomaly's mouth:** the wormhole, for the Return ending.
  - **Rogue planets:** starless worlds you can land on and mine.
  - **Derelicts:** salvage, logs and clues.
  - **Plicite drifts:** fuel you can mine far from port.
  - **Pirate bases:** where raiders come from, and a big prize.
  - **The edge:** past the Verge, the scanner returns a perfectly regular nothing. This is the Awaken finale.
- **Rumors** are sold at the Intrepid, and at outposts later.
  - Each one names an area that may or may not hold what it claims.
  - Buying several lets you narrow the area down.
  - The Intrepid's own log of where it came out of the anomaly is a free, true first lead. The mouth has drifted since.
- **Return** happens in stages:
  1. Find the mouth.
  2. Study it, with a probe dive into the anomaly and then a Lyceum research project.
  3. Stockpile the plicite needed to move the Intrepid.
  4. Fold the city-ship through and play the epilogue.
  - "The anomaly closing" gives the path a window.

### Endings v1 (AW-166, AW-170, AW-199) **[DECIDED 2026-11-01]**
- **An ending ends the career.** A full-screen ending (pixel art, text that fades in, a coda) is followed by a career report: years, credits earned, ore mined, specimens, compendium, stars visited, worlds scanned, landings, folds, contracts, raiders beaten, research, average crew level, Covenant clues and the closest clan. The save keeps its ending (`state.ending`), and the title screen shows "View Ending" instead of "Continue". Each finished career goes into a **hall of fame** in browser storage (`after-waking-hall-of-fame`, separate from saves), shown from the title screen.
- **Return, as built.** Moving the Intrepid (about 10,000 freighters' worth of mass) stays out of reach, so the volunteers go first:
  1. Find the mouth. The Intrepid's emergence log comes with the deep-field array: a 5 ly "emergence zone" on the star map that always holds the mouth (AW-200).
  2. Send a probe through (needs a probe bay and a probe). Its one frame shows the sky of the Intrepid's old course: the way home.
  3. Report to the council aboard the Intrepid: a hero's welcome, 25,000 cr, +10 standing with every clan.
  4. Volunteer to fly through, whenever you're ready. The story stops at the threshold. A captain with 3+ Covenant clues gets a stranger coda.
- **Awaken, as built.** At 5 clues the Covenant marks the edge on your charts: 24 ly past the outermost star of the Verge (AW-294; about 40–55 ly out, by seed). That's 5 blind folds on the starting 8 ly drive, 4 on a 13 ly drive and 3 with Dark Fold, an expedition planned around a full tank from the last outpost. A Covenant-sent captain's navigators can fix positions past the usual 40 ly limit, out to 6 ly beyond the edge. A deep-field sweep there finds the seam; flying into it ends the career. The captain wakes in a cryopod on the real Intrepid, voyage year 2,686 of 3,900. One way: no fold back. With all seven clues (AW-339), the ending tells the whole truth: the machines who built the Verge speak, explain why, and give the Intrepid a real world (docs/lore.md, The Deep Mystery). The hall of fame marks it.
- **The Covenant trail stays hard to find (AW-202).** No new errands. Once the three errands are done, the listeners mutter an oblique hint toward one unfound clue (changing every few weeks); the future-dated journal entry announces itself with one strange log line and glitches now and then; Sixth Sense notices a seam in about one landing region in three.

## Systems Map (Starflight → ours)
| Starflight system | Ours | Modern improvement |
|---|---|---|
| Starport (Arth) | The Intrepid hub | One clickable deck map instead of walking corridors; every service reachable by hotkey |
| Hyperspace travel | Instant fold between stars, then 0.25c in-system flight with time compression | No tedious flights between stars. Click a destination to see the fuel cost and risk before committing. Auto-travel stops when something is detected. See exploration.md. |
| Land anywhere | Environment ratings and vehicles | No landing on gas giants. Worlds are gated by tech you develop. Separate rover, boat, probes and EVA. See exploration.md. |
| Planet orbit/sensors | Survey screen | Overlay toggles for minerals, life and hazards; the scan stays saved permanently |
| Terrain vehicle | Surface exploration | Mouse or WASD control, a minimap, auto-return when fuel is low |
| Alien comms | Dialogue system | Posture plus topic system; full transcripts saved in the journal |
| Ship combat | Real-time combat | Pause-and-order option, readable damage feedback |
| Captain's log / notes | **Auto-journal** | Every clue, coordinate and statement logged, tagged and searchable; pin a clue to the map |
| Crew and training | Crew roster | Skill effects shown in tooltips ("Science 60: detects rare isotopes") |
| Save | Autosave and quicksave | Autosave at the hub and each fold; multiple slots |

**Other modern UI:**
- Remappable keys; resolution scaling.
- Tooltips everywhere.
- Undo for trade and outfitting at the hub.
- Optional difficulty settings: fuel strictness, combat speed, clock pressure.

## Scope Guardrails
- **Region:** about 200–300 stars, with procedural planets plus about 40 handcrafted key locations.
- **Aliens:** 5–6 races, each with a distinct communication style and a reason to matter to an ending.
- **Clans:** 6, with reputations shown in a single panel.
- **Build order:** core loop → survey/surface → comms → combat → clans/jobs → outposts → endings.

## Difficulty presets **[DECIDED 2026-12-03; the values are PROPOSED]**
The game modes become five presets that set every lower-level rule at once, from easy to brutal.

- **Custom:** the player can still change any single rule (4 outposts instead of 3, say). The setup then shows "Custom"
  instead of a preset's name.
- **The last preset is as brutal as possible.**
- **The time pressure is a rule like any other.** It's set by the preset, or by the player, including how aggressive the
  timeline is.
- **The game doesn't promise every ending.** Some playthroughs close doors (no den, no Infamy; a stubbornly hostile
  species, no A New Home), and so do some choices.

The names are naval ranks (decided 2026-12-03); the values are a first pass, to tune:

| Rule | Ensign | Lieutenant | **Commander** (default) | Captain | Admiral |
|---|---|---|---|---|---|
| Time pressure (clocks, the hostile hunt) | Off | Relaxed | Standard | Tight | Brutal |
| Ore and life | Plentiful | Normal | Normal | Normal | Scarce |
| Hostile creatures | None | Normal | Normal | Normal | Plentiful |
| Pirates | Rare, easy | Rare | Normal | Frequent | Frequent, hard |
| Crew pace and clan trust | Fast | Fast | Normal | Normal | Slow |
| Officer reliability | Unwavering | Normal | Normal | Limited | Limited |
| Alien species (when aliens are on) | Friendly only | Any | Any | Any | Hostile more likely |
| Saves | Any | Any | Any | Any | One slot (Ironman) |

Stars, outposts and aliens on/off stay the player's own choice in every preset, since they shape the Verge more than the
difficulty. **Time pressure** levels set how quickly clocks run. "Off" never ends a game on a timer, and crises wait for
story progress. The other steps' lengths will be tuned against the career report (docs/balance.md), so that Standard leaves a
competent captain time for one ending and Brutal leaves almost none.

**Built (AW-313):**
- **The presets** live in `src/sim/settings.ts` (`PRESETS`, `applyPreset`, `difficultyOf`). They're applied on the new-game page's Rank row.
- **The rank is never stored.** It's worked out from the career's settings, so older saves get one too.
- **Where it shows:** the career report's settings line and the hall of fame's Difficulty column.
- **Wired today:** ore and life, hostile creatures, pirates, crew pace and clan trust, and officer reliability.
- **Waiting on other work:**
  - **Time pressure (built, AW-314):** Off to Brutal, on the new-game page and in every rank. Its first clock is the strip-fleet's hunt
    (docs/aliens.md phase 3); other clocks can hang off `timePressureOf`.
  - **Alien disposition (built, AW-315):** the species is rolled at the new game by rank (Ensign friendly only, Admiral three in four
    hostile) and kept in the seed.
  - **Saves:** every career already has a single autosave and no way to reload an earlier point, so each rank plays as Ironman for now.

## Pressure Sources (clocks and crises)
Use **one main clock per playthrough** **[PROPOSED]**, possibly picked at random or by the story, plus smaller crises as events, so replays feel different.

**From your list:**
- Resource exhaustion on the Intrepid
- Political instability or civil conflict
- A powerful hostile species discovering the Intrepid

**Additional ideas:**
- **Reactor or hull fatigue.** The Intrepid is 2,700 years old and was never built to be a permanent station. Specific rare materials are needed for repairs.
- **Fold wake detection.** Every fold leaves a trace. The more you fold, and the closer to home, the sooner the hostile species finds the Intrepid. This puts the clock under the player's control.
- **Plicite monopoly.** A clan (Exchange?) corners the fuel supply and moves toward a coup. You either break the monopoly or join it.
- **Outbreak.** A specimen someone brought back, possibly you, starts an epidemic aboard. The cure is in a lifeform somewhere out there.
- **Outpost secession.** Outposts from several clans declare independence and stop sending supplies. That creates tension between their reputation and the Intrepid's.
- **The anomaly closing.** The Return ending has a window. Detected late, it becomes a race.
- **Simulation decay** (hidden, tied to Awaken). Distant stars quietly disappear from the map, then nearer ones. It looks like a catastrophe until you understand it. *It's a homage to Starflight's flaring stars with a different cause. We should check it doesn't feel derivative.*
- **The real arrival.** The real Intrepid reaches Kepler-186 at a fixed point. The simulation ends then, whether you're ready or not. This is a secret clock behind all the others.

## Meta Layer Ideas (Awaken) **[PROPOSED, light touch]**
- Clues appear in the game's own UI: a tooltip that's subtly wrong, a star-map coordinate grid that's suspiciously perfect, a log entry stamped with a timestamp from the future.
- Late game: the Archive "help" text starts answering questions you didn't ask.

**The Archive as first-run guidance (AW-24) [DECIDED 2026-10-29].**
- Each subject is explained once, the first time it comes up. The entries are in `src/data/archive.ts`; the rules for when each appears are in `src/sim/archive.ts`.
- **Subjects:** the Intrepid, folding, contracts, region signal, the sensor ring, drill depth, specimens, probes, raiders, the loan, and the rest.
- **Voice:** a formal technical record with the occasional plain Lyceum gloss. Nothing in it thinks.
- **Where it shows:** a strip below the screen, floating above any open window. It can be silenced, and the Journal's Archive tab re-reads the entries.
- **On the Awaken path,** `state.awakening` swaps in each entry's `strange` text. Nothing advances it yet; that comes with M5.
- The ending can briefly break the fourth wall, without becoming a gimmick that cheapens the other endings.

## Time Scale and Aging **[DECIDED: a win takes 5–50 game years]**
- **The captain ages.** Start at about 25–30. Retirement or death is the ultimate time limit, even in Explorer mode, but generous: it arrives around year 50 at the latest.
- **[PROPOSED] Succession.** When the captain retires, either end with an epilogue, or continue as a protégé or heir with an inherited ship, reputation and some skills. Succession also fits the "head of your clan" goal.
- **Crew age too.** Veterans plateau and eventually retire. Mentoring speeds up younger crew.
- **Where the years go.** In-system flight takes only hours, so time has to pass through other things. **[PROPOSED] time budget:**

| Activity | Game time |
|---|---|
| In-system flight | Hours to about 1 day |
| Surface expedition (exploring one region) | Days to weeks. Planets are huge, and a single world can hold a career's worth of sites. |
| Fold-drive refit (scales with distance; the engineer and paid yard crews shorten it) | Days to weeks |
| Refit and repair at the Intrepid | Weeks |
| Crew training course | Weeks to months |
| Drilling, extraction and on-site ore processing | Days to weeks per site; see exploration.md |
| Specimen tracking and capture | Hours to days |
| Research project | Months to years; it runs while you're out exploring |
| Outpost growth | Years |
| "Wait at the Intrepid" for research or events | Player choice |

- **Target [TUNE]:** a typical trip takes about 1–3 months door to door, which gives roughly 60–150 trips over a 15–20-year campaign. In Captain mode, waiting is a strategic cost, since the clocks keep running.

## Crew Progression **[DECIDED: modern skill trees, XP from use]**
- **XP comes from doing the job:**
  - Science: scans, probe dives, analysis.
  - Navigation: folds, flights, evasion.
  - Engineering: repairs, overloads, salvage.
  - Comms: conversations, negotiations, interrogations.
  - Medical: treating injuries, disease, specimen handling.
  - Captain: command decisions, combat, trade.
- **Levels give points in a station skill tree** with specialization branches **[PROPOSED]**, for example:
  - Science: Geology / Xenobiology / Probe Piloting.
  - Engineering: Drives / Systems / Fabrication.
  - Comms: Linguistics / Diplomacy / Signals.
- **Perks change what's possible, not just numbers.** "Deep Diver" lets probes go 30% deeper; "Xenolinguist" reveals hidden dialogue options; "Jury-Rig" allows one field repair per expedition.
- **Background traits** come from clan and upbringing: a Midshipman-trained engineer, a Covenant-raised medic who distrusts Archive tech.

### Slice 1: roster, XP, levels, hiring hall **[DECIDED 2026-10-22]** (AW-14)
- **The roster.** The captain is the player. Five officers (Science, Navigation, Engineering, Comms, Medical) hold one station each. Code lives in `src/sim/crew.ts`, content in `src/data/crew.ts`.
- **Levels 1–10 from XP.** Experience comes from the work, and a clan's trained stations earn +25%. The curve is set so a busy station reaches level 3–4 in the first ten trips and the cap takes most of a career (80+ trips).
- **Levels give small, steady bonuses:**

  | Station | Bonus per level above 1 |
  |---|---|
  | Science | +1 hex of sensor sweep at levels 4, 7 and 10 |
  | Engineering | +4% drill rate; −5% incident chance; −4% fold-drive refit time |
  | Navigation | −3% flight fuel; −2% fold fuel; −2% flight time |
  | Captain | +1% sale prices |
  | Comms | +3% contract pay |
  | Medical | −5% time lost to incidents; +3% specimen prices |

  Perks that change what's possible come in slice 2.
- **Wages rise with level.** The base is 30 cr/day at level 1, plus 7% per level. Clans adjust it: Freebooters ×0.8, Exchange ×1.1, Covenant ×0.95. Veterans cost more, which gives the economy a long-term money sink.
- **Hiring hall** aboard the Intrepid:
  - Five recruits, and the pool turns over every 30 days.
  - About half come from a clan that trains for their post; they start a level higher and learn faster.
  - Signing costs 15 days' wages. The new officer replaces the current one, who goes ashore.
- **Upbringing [DECIDED 2026-10-25]** (the second half of a background, after clan). It follows from when someone was born relative to the Waking (AW 0), and it's fixed for life:

  | Upbringing | Who | Effect |
  |---|---|---|
  | Decks-born | born after the Waking, raised aboard the Intrepid | shore leave lifts their mood 50% faster |
  | Settlement-raised | born after the Waking, raised on a settlement (about a third of the Waking-born) | long hauls wear on them half as much |
  | Cryo-child | went under before age 12 | +10% experience |
  | Remembers Earth | went under at 12 or older | loyalty slips half as fast |

  Officers range from their early twenties to about sixty, so sleepers are the majority, as they would be thirty years after the Waking.
- **Later slices:** perk trees with three branches per station; aging, retirement and mentoring; injuries.
- **The captain's own tree:** Trader / Explorer / Diplomat / Commander. This shapes playstyle and endings.
- **Scope target:** 6 stations × 3 branches × about 5 perks, plus traits.

### Why replace an officer? (AW-205, AW-206, AW-207) **[DECIDED 2026-11-02]**
Playtest: the starting five level as fast as anyone and never leave, so the hiring hall had nothing to offer. Three changes:
- **Signature talents (AW-207).** Every recruit brings one talent from their station's three (15 in all, `src/data/talents.ts`), something no level gives: a tank rigger (+25% fuel), a dark-fold pilot (blind folds reach 80% at no extra fuel), an Archive tracker (rare plants on the region chart), a morale officer, a bounty broker, and so on. The starting crew and deck volunteers are green: no talent. A Family Ship protégé inherits the mentor's.
- **Retirement (AW-206).** Each officer retires at a fixed age of 58–66 (Longevity +5, Loyalty +2), with a trip's notice. A level-8 veteran is strong now but has fewer years aboard.
- **Difficulty settings (AW-205).** Chosen on a second new-game page and fixed for the career:
  - **Universe:** galaxy seed, number of stars (16/22/30/40; 9/12/15/18 charted), ore abundance and life abundance (Scarce/Normal/Plentiful). These are packed into the seed's bits above 2^32, so the World regenerates them. The dice see only the low 32 bits, so a base seed keeps its layout.
  - **People:** crew leveling rate (×0.6/1/1.6), crew reliability (Limited/Normal/Unwavering), retirement and quitting on/off, clan trust growth (×0.6/1/1.5, gains only), pirate frequency (×0.4/1/1.7), pirate strength (×0.75/1/1.3, and bounties scale with it).
  - **Reliability** sets where moods settle, when long hauls start to wear (90/75/45 days), how fast loyalty erodes, and the notice threshold. Unwavering is how the game played before; older saves keep it.
- **The way back:** a green volunteer from the decks waits in the hiring hall for every empty post (level 1, a quarter of the usual fee).
- **Balance:** at Normal, the career report shows no broke careers for either profile, and novices end with about 207k cr. Under Limited, novices who never share profits lose 8–15 officers per career, but none go broke.

## Ship Classes **[DECIDED 2026-11-06]** (AW-103)
Your third-rate freighter can only be improved so far. Each clan builds one hull (`src/data/hulls.ts`, rules in `src/sim/fleet.ts`).

| Hull (clan) | Mass t | Hold t | Fuel | Fold ly | Cruise c | Combat | Landing | Other | Price |
|---|---|---|---|---|---|---|---|---|---|
| Third-rate freighter (start) | 1,800 | 200 | 60 | 8 | 0.25 | 100 hull, laser 6 | 1.3 g, 2.5 atm | 16 racks | resale counts it at 60k |
| First-rate (Helm) | 1,800 | 220 | 75 | 10 | 0.32 | 110 hull | 1.5 g, 4 atm | none | 120k |
| Bulker (Diggers) | 3,000 | 500 | 100 | 8 | 0.18 | 160 hull, laser 4 | 2.2 g, 15 atm, corrosion lining built in | drills 1.5 t/h, lift-offs ×0.85 | 180k |
| Scout (Lyceum) | 1,100 | 80 | 110 | 13 | 0.40 | 60 hull, laser 4 | 1.3 g | survey array built in, 28 racks, room for the Lyceum's researchers | 150k |
| Listener (Covenant) | 1,400 | 140 | 80 | 9 | 0.28 | 80 hull, laser 4 | 1.3 g | quiet, blind folds, deep-field array built in, seam sense | 170k |
| Corsair (Freebooters) | 1,800 | 180 | 70 | 10 | 0.35 | 160 hull, laser 14, shields 6 | 1.4 g | pirate colors, one quirk | 200k |
| Destroyer (Midshipmen) | 1,600 | 100 | 70 | 10 | 0.40 | 220 hull, laser 18, kinetic 20, shields 10 | 1.3 g | 8 racks | 260k |
| Merchantman (Exchange) | 3,400 | 650 | 110 | 8 | 0.20 | 260 hull, laser 12, kinetic 12, shields 14 | 1.0 g, 2 atm; can't take struts or pressure hulls | none | 400k |

- **Combat speed** (new stat) sets running and maneuvering in a fight: freighter 1, first-rate 1.1, bulker 0.8, scout 1.3, listener 1.05, corsair 1.15, destroyer 1.3, merchantman 0.85. Raiders run 0.95–1.15.
- **Fold fuel already scales with mass**, so the heavy hulls pay for their size at every fold and landing.
- **Listener:** +0.25 to seeing raiders first (cap 0.95), raiders come 30% less often, blind folds reach 90% of the drive's range with no extra fuel, and a 15% chance per first landing in a region to catch the seams clue.
- **Corsair:** raiders come 40% less often; Helm's standing drops 1.5 each time you dock. It's secondhand, with one quirk rolled at purchase (tuned drive, false bulkheads, hot guns, leaky tanks, patched hull, or a known silhouette that cancels the pirate colors).
- **Upgrades the starter can't take:** Mk II and top-tier gear needs a hull built for it.

  | Upgrade | Hulls |
  |---|---|
  | Cargo pods (hold Mk II) | First-rate, Bulker, Merchantman |
  | Core drill | Bulker |
  | Pressure hull Mk III | First-rate, Bulker |
  | Fold drive coil Mk II | First-rate, Listener, Corsair, Destroyer (the scout's drive is already 13 ly) |
  | Survey array Mk II | First-rate, Scout, Listener |
  | Long-baseline array | Scout, Listener |
  | Pressure-rated probe racks | Scout |
  | Kinetic battery | Corsair, Destroyer, Merchantman |

  The scout can't take the expanded hold; the merchantman can't take landing struts or pressure hulls. Built-in gear counts as installed (for "requires") and costs no upkeep. Ships that already carry restricted gear keep it. Every ending stays reachable in the starter freighter.
- **Buying:** cash only, at the Intrepid, from a clan that counts you as at least Friendly. Your own clan's discount and the builder's standing apply. A new ship is berthed with full tanks, and her fold drive is ready (AW-244: each ship keeps her own refit). One ship of each class (AW-249). The Intrepid's yard lists only what it sells: the Corsair appears only at a pirate's den.
- **Berthing** at the Intrepid is free. Taking command of another ship takes half a day and needs the yard idle and the hold and racks to fit. The rover, the boat and their gear (and charge), the hold and the specimens move with the captain; fitted gear, fuel, probes and battle damage stay with the ship. The drills (deep-core drill, lattice sleeves) ride on the rover's rig, so they move too (AW-268); the plicite-bit core drill needs a Bulker's crane and reactor taps, so it stays aboard unless the new ship is a Bulker. A spare the new ship already has stays with the old one. Outposts come later (AW-230).
- **Selling** a berthed ship pays half of its hull and fitted gear.
- **Not in v1:** Exchange financing, enlisted crew limits per hull, ship renaming.

## Combat **[DECIDED: turn-based, inspired by ships of the line]**
**The model.** Age-of-sail fleet battles: hours of maneuvering and long-range fire, decided by positioning, endurance and nerve. Shots traded at extreme range, damage that cripples before it kills, and ships that strike their colors rather than die.

| Age of sail | After Waking |
|---|---|
| Long-range broadsides, slow reloads | Long-range batteries with recharge or heat cycles. Most shots miss at range. |
| The weather gauge (upwind advantage) | **The gauge:** sensor advantage. Approaching out of a star's glare, from a planet's shadow, or from higher orbital energy. |
| Shot at the rigging cripples a ship's maneuvering | **Targeting choice:** drives (cripple), weapons (disarm), hull (sink), sensors (blind) |
| Damage-control parties mid-battle | The engineer assigns repair crews each turn; that's when Engineering XP pays off |
| Striking colors / surrender | Surrender is always available to both sides, with the consequences carried forward (cargo seized, reputation, prisoners) |
| **Prizes and boarding** | **Disable and board** an enemy to capture it: sell the hull, salvage parts, ransom the crew. This is the Freebooters' trade. |
| The chase | Many fights are pursuits. Speed, drive damage and fold-refit timing decide whether you escape. |

**Mechanics [PROPOSED]**
- **Simultaneous turns.** Each side plots orders, then they resolve together. A turn represents about 5–10 minutes, so a full battle takes a few hours of game time. That matches the age-of-sail feel and the game's time scale.
- **Map.** A 2D tactical plane with range bands. Bodies give cover and can block sensors.
- **Weapons by range:**
  - Lasers hit at light speed but weaken with distance.
  - Kinetic batteries hit hard but are dodgeable at long range.
  - Missiles have flight time, and point defense can shoot them down.
- **Heat and power** are the limits.
- **Every station has an order to give:**
  - Navigation: maneuver and evasion.
  - Engineering: power, heat and repair crews.
  - Science: sensor lock and targeting.
  - Comms: jamming and hailing (parley, bluff, demand surrender).
  - Medical: casualties.
- **You fly a freighter, not a warship.** Escape, parley and surrender are real outcomes, not failures.
- **Fights are 5–20 turns,** with auto-resolve for trivial encounters.
- **Building it with agents.** Deterministic resolution means agents can test it automatically and balance it through thousands of simulated battles.

### Combat v1: pirates **[DECIDED 2026-10-25] (M3)**
The first slice of the ships-of-the-line model. Pirates only; rival captains, aliens and boarding come later.

**When it happens.** As you spool the fold drive to leave a system with cargo aboard, a raider may drop out of the star's glare. The chance grows with the value of the hold and how far out you are: none at the home stars, low at the charted stars, higher in uncharted space. Leaving empty is safe. A typical career sees an interdiction every five or six trips.

**The hail.** The raider's captain demands a share of the hold (about a third by value). You choose:
- **Pay** and go: lose that share, no fight.
- **Talk**: the comms officer tries to bargain the demand down (comms level, captain level), or bluff them off entirely. Fails into the demand or a fight.
- **Run**: navigation level and drive state against the raider's speed. Escape folds you out; a failed run starts the fight at close range.
- **Fight.**

**The battle.** Simultaneous turns on three range bands (long, medium, close). Each turn you give four orders:
- **Helm (navigation):** close in, hold range, open range, or evade.
- **Guns:** fire at their drives, weapons or hull, or hold fire.
- **Engineering:** repair your worst-hit system, or push power to shields or to the guns.
- **Comms:** demand their surrender, offer yours, or stay quiet.

Damage hits four systems: **hull, drives, weapons, sensors**. Crippled drives can't run or close; crippled weapons can't fire; blinded sensors miss more. Lasers are steady at any range, kinetic batteries hit hard up close and miss at long range. Science level sharpens aim; engineering level speeds repairs.

**Endings.** Either side can **strike its colors**. Pirates strike when badly hurt or disarmed. You win their bounty (Helm pays for raiders) and salvage. If you strike, or your hull fails, they take most of the hold and your credits are safe: they want cargo, not a murder charge. You can also **escape** by opening range and folding when the drive is ready. Nobody dies in v1; damage carries over until the Intrepid's yard repairs it (credits and days).

**Damage after the fight [DECIDED] (AW-263).** What a fight breaks keeps mattering until the yard fixes it:
- **Drives:** burns take longer (up to 2×) and burns and folds cost more fuel (up to 1.5×). Dead drives (100%) crawl: burns take 4× as long and twice the fuel, and the only fold they make is a limp home to the Intrepid. Or call a **Helm tow** home: 2,500 cr + 500 cr per ly, half a day per ly plus a day, and −3 Helm standing. Helm puts it on your account (AW-267): at each docking it collects what it can, always leaving a month of wages and upkeep in hand, and what's owed counts against net worth.
- **Sensors:** scans and surveys take longer (up to 2×); dead sensors can't scan or survey.
- After a fight that leaves either at 20% or worse, the journal warns you to head back for repairs, and the system view shows it.

**Gear.** Midshipmen and Helm sell weapons (laser battery, kinetic battery), deflector shields and armor plate. The stock freighter carries one light laser. Captain and comms experience come from encounters; the gunnery and evasion perks already planned come alive.

**Balance target.** An honest freighter that pays costs about 5% of career income; a fitted ship that fights well breaks even or profits on bounties. The bot pays by default, so the career report measures the cost.

**v1.1 (playtest 10, AW-160/161/162) [DECIDED 2026-10-29].**
- **Raiders size you up.** Fighting power is (laser×0.7 + kinetic×0.6 + shields×0.8) × √(hull/100). A raider weaker than your ship attacks only with probability (ratio)³. A battered ship looks weaker.
- **Battle experience follows orders.**
  - Helm maneuvers train the navigator, with a bonus for a clean evade.
  - Hits train the captain (command) and science (targeting).
  - Engineering power orders and repairs train the engineer; demands train comms.
  - The debrief lists each station's gains.
- **Taking a prize.** When a raider strikes, you board her:
  - Salvage, as before.
  - Helm's bounty for the captain: 2,000 / 4,000 / 7,000 cr by raider class.
  - Part of their plunder, if your hold has room.
  - Their crew: turn all of them in at 400 cr a head, or offer the one or two promising ones a berth. Those Freebooters wait a year in the hiring hall at half the signing fee, a little more loyal than most.

**v1.2: contacts in flight and auto-combat (AW-20, AW-163) [DECIDED 2026-10-29].**
- **Contacts in flight.** A raider can be waiting on an in-system route as well as at the fold.
  - Each leg with cargo aboard rolls 35% of the system's departure chance, scaled by the leg's length (full at 2 AU or more).
  - The burn stops 30–75% of the way along, wherever they're met. The roll is fixed for the route and the day, so the flight plan knows where the ship will stop.
  - One raider per system visit: after an in-flight contact, the departure fold is clear.
- **Who sees whom.** Your sensors see them first with a chance that grows with the sensor array and the science officer, and shrinks with sensor damage. At a quarter light-speed nobody can fight; they have to match your burn. You choose:
  - **Steer wide** (only if you saw them first): costs a quarter of the leg's time; navigation and science improve the odds. If it fails, they hail.
  - **Hold your burn**: the run, easier if you saw them first. If it fails, the battle starts at medium range.
  - **Hail them** (or answer their hail): drop to combat speed and take the usual hail (pay, talk, run, fight).
  - **Drop to combat speed and attack**: battle at long range. Hunting raiders for prizes is allowed.
  - Afterwards, the debrief offers to continue the flight.
- **Auto-combat.** **Fight it out** and **Break away** leave the encounter to the officers, turn by turn, with the log scrolling. **Take command** returns control at any point. Auto-fight stops at the prize, so the captives are still the captain's call.

**v1.3: pirates v2 (playtest 12, AW-184) [DECIDED 2026-10-31].**
- **Geography:**
  - Helm patrols the home stars, so there are no raids there.
  - The charted stars are the busiest lanes: base 22% per departure.
  - Uncharted space thins out from 11 ly and is empty past 22 ly; nobody worth robbing goes out there. Pirate bases (AW-169) and aliens (M6) take over.
- **Lingering:** the chance scales ×0.5 on a quick visit, up to ×2 after 60 days in the system.
- **Hold value:** the chance scales with what you carry, up to ×1.5.
- **Reckless raiders:** even an outgunned raider attacks 12% of the time.
- **The marauder,** a heavy raider (hull 230, laser 15, kinetic 26, shields 13). The corsair is toughened to 175 hull and 10 shields. Against a strong captain, heavier ships are picked more often.
- **Star-map intel:** each star shows its raider activity and the reported raider types. Unvisited uncharted stars show "No intel".

## Star Systems: World Generation 2 **[DECIDED 2026-10-26] (AW-145)**
Generation 1 gave every star our Solar System's layout: small rocky worlds inside the frost line, giants outside. The exoplanet surveys say otherwise, so new games use generation 2. Saves remember which generator built their universe (`state.worldGen`; old saves are generation 1), so a game in progress never reshuffles.

- **What the surveys found:**
  - Small planets (super-Earths and sub-Neptunes) are the most common, mostly well inside 1 AU.
  - They often sit in compact "peas in a pod" systems of similar, evenly spaced worlds.
  - Red dwarfs host a couple of small planets each but rarely giants.
  - Hot Jupiters are rare (about 1% of Sun-like stars).
  - Giants are likelier around heavier stars.
- **Architectures** (weights by star class, in `bodies.ts`): compact, solar-like, hot Jupiter, warm Jupiter, sparse, giants-dominated. Red dwarfs are 60% compact; A stars lean to giants. Hot Jupiters run a little above the real rate, for variety.
- **Mini-Neptunes** (2-4 Earth radii, no surface) are a common planet type; probes can dive them like ice giants.
- **The habitable zone scales with the star:** a world gets Earth's sunlight at sqrt(L) AU, so a red dwarf's temperate band is a few hundredths of an AU out. Radiation is measured against that distance too, so close-in red-dwarf worlds aren't all lethal.
- **Planets are numbered in order from the star,** and the fold limit hugs the outermost world (compact systems are tiny).
- **Home systems** stay solar-like with three easy worlds, and the Meadow is always a real planet near a mild orbit (in generation 1 it could land on a belt asteroid).

Career report: no broke careers; novice and competent income about where they were.

## Settled Answers (2026-10-21)
1. **Fold arrival:** at the system's edge (the outermost planet's orbit).
2. **Landing:** the freighter lands. A dropship comes later for heavy freighters.
3. **Starting clan:** player's choice, but not in V1.
4. **Combat:** turn-based, inspired by ships of the line (see above).
5. **Title:** *After Waking*.

## Title Shortlist (for the record; we chose *After Waking*)
| Title | Notes |
|---|---|
| **Starfold** | A nod to Starflight plus the core mechanic. A tiny 2023 game-jam game on itch.io uses the name. That's fine for a private project, but it would need a trademark check before any release. |
| **After Waking** | The in-world calendar (AW), with a double meaning that pays off in the Awaken ending. No exact game title found; "Waking" (2020) is close. |
| **Waking Stars** | Ties together the colonists' awakening and the twist. |
| **The Long Fold** | Says something about the journey and the Intrepid's fuel problem. |
| **Intrepid** | Simple and strong, but generic and widely used. |

Avoid: **Homeworld** (a major franchise), **ADR1FT** (an existing game, too close to "Adrift"), and **Cosmos** (generic and unsearchable).

## Exotic Seas (AW-189) **[phase 1 DECIDED 2026-10-31]**
- **World generation 3.** New games get seas that aren't water; old saves keep generation 2 unchanged. A world's sea follows only from its temperature, pressure and air, assigned after the rest of the system is built and from its own random streams, so nothing else moves:
  - **Ammonia:** −100 to −35 °C, at least 0.3 atm.
  - **Methane and ethane:** −186 to −150 °C, at least 0.3 atm.
  - **Sulfuric acid:** corrosive air, 100–330 °C, at least 1 atm.
  - **Never:** water worlds, volcanic worlds, asteroids, or the home systems' easy worlds.
- **Lowlands are liquid** below elevation 0.34, like a terrestrial world's lakes. They're never frozen: that's why it's that liquid.
- **Seabed:** 2–3 deposits per sea region, of what the sea is made of (`SEAS[sea].dredge`):
  - ammonia (a new commodity, 45 cr/t) and water ice;
  - methane and water ice;
  - copper, rare earths and a little platinum dissolved in acid.
- **Life:** half of all methane worlds hold life, in the sea only: azotosome drift (rare) and tholin mats.
- **Landing** uses the existing hull ratings:

  | Sea | What it takes to land |
  |---|---|
  | Ammonia | Most worlds with the stock ship |
  | Methane | Pressure hull Mk II, for the cold |
  | Acid | Ceramic hull cladding (AW-188), plus Mk II or the new **Pressure hull Mk III** (100 atm, 400 °C; research "Deep-pressure hulls", Midshipmen: 40 t titanium, 8 t uranium) |

- **Crossing the seas** (AW-376 replaced the boat with the amphibious rover; see exploration.md):
  - ammonia: the **amphibious conversion** as it is (Midshipmen, 12k);
  - methane, nitrogen and acid: the conversion plus the **sealed hull** (Midshipmen, 10k).
  - (Until AW-376: cryo floats 18k, cryo floats Mk II 26k and an acid-lined boat hull 20k, all for a separate survey boat.)
- **Phase 2 (AW-190), world generation 4 [DECIDED 2026-10-31].**
  - **Thick-air moons.** Moons of giants (radius ≥ 0.3, ice or barren, bare temperature below −110 °C) keep thick air with a 45% chance: 0.8–1.8 atm of nitrogen and methane, with a toxic haze. Titan's haze cancels most greenhouse warming, so they warm by only 4–14 K. They become ice worlds with lower radiation, and each decides from its own stream.
  - **What they get:** the warmer ones get methane seas, the coldest **nitrogen seas** (−213 to −196 °C). Nitrogen seabeds hold water ice and deuterium-rich ice.
  - **New gear:** a **Cryogenic hull** (Lyceum, 30k, lands down to −240 °C) and **Cryo floats Mk II** (Midshipmen, 26k, after the cryo floats) for the boat.
  - **How common** (8 seeds, about 1,240 landable bodies): methane 30 (was 5), nitrogen 4, ammonia 23, acid 39.

## Continents (AW-210), world generation 5 **[DECIDED 2026-11-02]**
- **Before:** terrestrial worlds were one landmass with lakes (sea line 0.32 on small-scale noise), and ocean worlds three-quarters sea in island chains. Nothing worked at continent scale.
- **Now:** new games' terrestrial worlds (not home gardens, not exotic-sea worlds) each pick a sea share: a quarter dry (12–30%), half continental (35–60%), a quarter mostly ocean (60–78%).
- **How:** height mixes 40% local relief with 60% of a planet-scale field (feature size about a fifth of the planet's width). The sea line is set by a quantile table, so the share comes out close to the pick. Stored elevation is shifted so the sea line stays at 0.32, where the renderer expects it.
- **Seams and plants** stay ashore, preferring ground the rover can reach from the landing. Open-sea regions refuse a landing, as on ocean worlds, and are never the default pick.
- **Maps:** the region chart and planet disc draw these worlds' real coastlines (`continentalLevel`). Other worlds still use decorative noise.
- **Old saves:** generation 4 or earlier is untouched.
- **Career report:** competent captains about −5% per trip late on. Novices about −15% per trip but end with the same credits (204k vs 207k), 0/6 broke.

### A pirate's life, phase 1 (AW-297) **[DECIDED 2026-11-28, built]**
- **Hunting (revised 2026-11-28):**
  - **Real guns:** it takes more than the freighter's cutting beam: a laser or kinetic battery, or a warship's batteries. The weapon upgrades say so in the yard.
  - **A quiet option:** a "Hunt for a merchant" button on the system view's rail, shown only to armed ships. Until your first attack, it opens a warning first, setting out what piracy costs.
  - **Never under Helm's eye:** not at the home stars, nor in a system with a Helm patrol station.
  - **A week's watch:** you lie in wait for up to 7 days, ending when a merchant comes within reach. The daily chance is 30% at the charted stars and 20% in uncharted space, thinning past 11 ly and gone by 22 ly. That's about 92% within a week at a charted star.
  - **The fight:** you can attack or let it pass. Attacking out of the dark starts the fight at close range. The merchant runs, shoots at your drives, and strikes once it's hurt or can't run (drives at 60%+, on a demand).
- **Ships at a den:** a ship keeps a berth (ShipState.berth). A Corsair bought at a den waits there, and so does the ship you swap out of it. Ships left at the Intrepid stay there until you're an outlaw; then every ship of yours can be commanded at any den. You sell a ship where she's berthed. A den's Shipyard tab carries its fittings and the same ship cards as the Intrepid's.
- **Merchants (data/combat.ts):**

  | Merchant | Hold value |
  |---|---|
  | Ore hauler | 4–8k |
  | Free trader | 7–14k |
  | Exchange freighter | 14–25k |

  The stock freighter can take a hauler (about 74%) but not the others. A Corsair takes all three (85–96%). After any attack, merchants avoid that system for 60 days. Piracy should pay better than mining, as the upside of closing other doors (2026-11-28): a Corsair rotating through the unpatrolled charted stars on week-long watches grosses about 56–78k per 100 days, against mining's ~43k, before repairs and an outlaw's costs.
- **Witnesses:** an attack is reported if the merchant gets away, if you break off, or if it happens where Helm watches (home stars, Helm patrol stations). A clean takedown still gets out 15% of the time (a distress call). A report costs Helm −15, the Exchange −10 and the victim's clan −10, and gives the Freebooters +3. A quiet takedown gives the Freebooters +2.
- **Outlaw:** Helm hostile (−40).
  - The Intrepid won't dock you. Folding there holds station 0.7 ly off, where you can hail it: pay down the note, or pay Helm's fine (5,000 + 3,000 per reported attack) to drop to cool standing and dock.
  - The note stops auto-debiting but keeps compounding.
  - Exchange enforcers (hull 170, fast, no bounty) hail outlaws folding out, 15% + 5% per unpaid installment, up to 35%. Pay the unpaid installments (credits, then the hold), talk them down to half, run, or fight. Beating one costs Exchange −12 and Helm −5.
  - Stranded: the Exchange and Helm won't come. A Freebooter tug hauls you to the nearest known den for 3,000 + 400/ly, leaving 20 fuel. Or turn yourself in: Helm hauls you home, and 1.5× the fine goes on the note. There's always a way back.

### A pirate's life, phase 2 (AW-297) **[DECIDED 2026-11-29, built]**
- **The den as home port:**
  - **The fence:** buys at 80% of the Intrepid's price.
  - **The black market:** every clan's rover and combat gear at 1.4×, whatever they think of you, plus the den-only Ripper battery and salvaged plating. No probes.
  - **The den's yard:** patches battle damage at 1.5× while you wait.
  - **A hiring hall:** Freebooter hands, turning over monthly.
  - **Tab order:** a den's tabs follow the Intrepid's: fence, fuel, shipyard, hiring hall, then jobs.
- **A den's board (src/sim/denjobs.ts), alongside its supply runs:**
  - **Raid:** take 2–3 merchant ships anywhere after signing, 3,000 cr each from the den. The holds are yours too.
  - **The convoy:** an escorted Exchange convoy (hull 260, 16+18 guns, shields 12, a 30–45k hold) passes a named system within 15 ly, never one Helm patrols, in a window of days after signing. Each day's watch there in the window finds it half the time. Taking it completes the job (9–12k).
  - **Smuggling:** 4–10 crates (2 t of hold each) for a known outpost of another clan within 15 ly, or the Intrepid (never offered to an outlaw).
    - **Inspection on arrival:** 35% at the Intrepid, 50% at a Helm station, 20% elsewhere. A Corsair raises it ×1.4; the comms officer lowers it 5% a level; a Freebooter captain ×0.75.
    - **Through:** you're paid where you delivered.
    - **Caught:** the crates are seized, Helm fines 800 cr a crate and takes −8, and the job fails.
- **Barred outposts:** a clan that's turned hostile won't clear you to land at its outpost at all, by descent or by hop.
- **Breakouts:** a den posts one when the captain knows of a Helm patrol station within 15 ly: 2–4 of its people are held there (10–18k).
  - **The raid:** in orbit over the station's world with the job signed, "Break them out" (a confirm) opens a fight at medium range with the station's patrol cutter (hull 200, 16+14 guns, shields 14, speed 1.2, no bounty).
  - **Winning:** frees them. Helm −35, which makes most captains outlaws, and the Freebooters +8. Up to 3 of the freed wait at any den's hiring hall for a year at half the fee.
  - **Breaking off or striking:** Helm −15; striking also means Helm impounds 70% of the hold.
- **Outposts are laid out as the Intrepid (AW-301):** gear cards with the Show filter, contract cards, and a Depart tab. Resting ashore there counts as shore leave and restarts the long haul, so it's an outlaw's only shore leave.

### A pirate's life, phase 3: Harrow's Reserve, the Infamy ending (AW-297) **[DECIDED 2026-11-29, built]**
- **The legend:** in AW 9, Captain Vesna Harrow of the Long Goodbye took the Exchange's payroll freighter and the first-year plicite reserve aboard, and vanished.
- **Infamy:** merchants taken, plus attacks Helm has on file, plus 3 for each breakout. At 8 infamy, with the Freebooters friendly or better, the old hands at a den's bar tell the story for a 500 cr round. The den's Jobs tab shows the trail once infamy reaches half that.
- **The trail (src/sim/infamy.ts):** every place is fixed by the seed, near a den (or the Intrepid, with no den) and never where Helm watches.
  1. **The story:** names the system where Harrow's shuttle was found.
  2. **The wreck:** "Search the shuttle's wreck" on the system rail (12 hours) finds her ciphered charts. Her quartermaster, Ivo Brandt, has the key, and Helm holds him.
  3. **The quartermaster:** spring him from the nearest Helm patrol station. With no station in the universe, he's on a Helm prison transport in a quiet system. Its patrol cutter fights. Winning costs Helm −35 and gives the Freebooters +5. Losing costs Helm −15.
  4. **The ghost ship:** the Long Goodbye drifts in another system, with an Exchange salvage cutter already alongside (hull 190, 14+16 guns, shields 11). Beating it costs Exchange −10, and her log names the world and region. Losing just means coming back.
  5. **The reserve:** land in that region of a barren or desert world the stock ship can land on, then "Raise Harrow's Reserve" (1.5M cr). This ends the career with the **Infamy** ending.
- **The ending:** a cinematic (src/data/ending-infamy.json: eight panels from the bar to the bar you buy, voiced by Kokoro, under a recorded celebratory score instead of the synthesized chords), then the ending card (MOSS seed 1) and text. The career report adds merchants taken, infamy and the reserve.
- **Universes without dens:** no den, no trail. The Infamy ending is locked there (decided 2026-11-29; founding outposts may change that one day). A universe without a Helm station keeps the quartermaster on a Helm prison transport in a quiet system.

## Clan Relations (AW-22) **[DECIDED 2026-10-31]**
- **Standing.** Every clan rates you from −100 to +100 (`src/sim/reputation.ts`). The tiers:

  | Tier | Range | Contract pay | Gear prices |
  |---|---|---|---|
  | Hostile | −40 or below | No work | Won't sell |
  | Cool | −40 to −10 | ×0.9 | +10% |
  | Neutral | −10 to 20 | ×1 | normal |
  | Friendly | 20 to 50 | ×1.1 | −5% |
  | Trusted | 50 and up | ×1.2 | −10% |

  - A hostile clan also won't run your research or sign on with you.
  - Contracts it already gave you still pay, at the Cool rate.
- **Where you start:** your own clan at +25 (Friendly). A Freebooter captain starts Cool with Helm (−20) and the Exchange (−15). Everyone else starts at 0.
- **What moves it:**

  | Event | Change |
  |---|---|
  | Contract delivered | +4 to +12 (bigger jobs, more) |
  | Contract lapsed | −12 |
  | Research commissioned | +5 |
  | Gear bought from a clan | up to +5 (scaled by price) |
  | Exchange installment paid | +1 |
  | Exchange payment missed | −8 |
  | Helm obligation skipped | −15 |
  | Raider taken | Helm +3 to +5 |
  | Raider crew given a berth | Freebooters +4 |
  | Covenant errand | +6 |

- **Ripples.** A change spills onto other clans at half strength, times their tie (`CLAN_TIES`, from −1 to +1):
  - Helm–Midshipmen +0.4; Helm–Lyceum +0.2; Midshipmen–Diggers +0.3.
  - Helm–Freebooters −0.6; Exchange–Freebooters −0.5; Lyceum–Covenant −0.5; Exchange–Diggers −0.2; Helm–Covenant −0.2.
- **Drift.** Standing relaxes toward where it started by 15% a year, so one bad year isn't permanent.
- **Seen in:** the Clans panel, standing tags on contract cards and Shipyard prices, and a journal line whenever a tier changes.

## Outposts (AW-23) **[DECIDED 2026-11-11]**
Small, permanent establishments, from about 40 people to a few hundred. Not cities. Each is run by one clan.

| Clan | Outpost | Placed |
|---|---|---|
| Lyceum | Research station | The Meadow's system (on the Meadow about one time in five), otherwise a living world |
| Freebooters | Pirate's den | Isolated: uncharted, far from the Intrepid |
| Diggers | Refinery | The richest ore world they can find |
| Exchange | Trading post | A busy charted star with easy landing |
| Covenant | Telescope array | Airless and quiet, away from the raiders, toward the edge of near space |
| Midshipmen | Drydock | A charted system on the main routes |
| Helm | Patrol station | The charted system worst hit by raiders, where it cuts raids |

- **Where:** on planet surfaces, one per region. Several can share a system or a world. Orbital and deep-space outposts come later (AW-238).
- **Within a new captain's reach (AW-357, world gen 10) [DECIDED 2026-12-12]:** placement strongly favors charted stars within
  10 ly, on worlds a stock freighter can land on with no upgrades. Every clan but the Freebooters keeps to the charted (or home)
  stars; beyond 10 ly scores ×0.12 and a world needing upgrades ×0.08. The den stays hidden (uncharted, 10–22 ly) but also
  wants a pad any freighter can use. Over 200 galaxies every non-den outpost met all three, and with the default 3 outposts the
  Meadow's system had one in 64% of galaxies. Careers on older world generations keep their outposts where they were.
- **How many:** a new-game universe setting, 0–7, default 3. The seed picks which clans. Careers already under way get the default 3; nothing already generated changes.
- **On the charts:** every outpost is known from the start except the pirate's den. You find the den by visiting its system, or the Freebooters tell you once you're Friendly.
- **Getting in:** land in the outpost's region. The ship sets down on its pad and the Outpost panel opens; no rover is needed. From orbit it shows on the region chart.
- **Services:**
  - Fuel at a markup.
  - A small shipyard with some of the owning clan's own gear.
  - A board with one or two harder, better-paid jobs.
  - The trading post buys cargo.
  - The Corsair is sold only at a pirate's den, so a career without one has no Corsair. Rare outpost-only gear comes later (AW-241).
- **The pirate's den:** landing clearance is rolled on Freebooter standing: Hostile 0%, Cool 25%, Neutral 50%, Friendly 80%, Trusted 100%. Refused, a den ship comes after you through the usual raider encounter, and you can't land again that visit.
- **Freebooter standing:**
  - Any fight with raiders costs −4 with the Freebooters, on top of the existing spillover from Helm.
  - Happy officers raise their own clan's standing (every clan), about +1 a month each, capped.
- **Jobs:**
  - Passenger runs from the Intrepid to outposts ("passengers", not colonists). Passengers take about 1 t of hold each. They're offered only if the current ship can land there.
  - Outpost jobs use the existing kinds (supply runs, surveys, specimens) with bigger quantities, tighter deadlines and 1.6–2× the pay, each with its clan's flavor. The patrol station posts pirate hunts (AW-229).
- **Later:** founding your own outposts (AW-239), and hostile actions against or between outposts (AW-240).
- **As built:**
  - **Placement** (`src/sim/outposts.ts`):
    - Each clan scores every surface world for appeal, times 0.6 if the star already has an outpost, times 0.4 beyond 15 atm or 2.2 g, times seeded jitter.
    - Only worlds the best-fitted ship could land on count (a Bulker with struts, pressure hulls, cryo, corrosion and radiation shielding).
    - From world gen 10 the scores are `appeal10`: the reach rules above on top of each clan's own taste.
    - The pad is the region's landing tile; the buildings stand three hexes east.
  - **Services** (`src/sim/outpostservices.ts`):
    - Fuel ×1.5.
    - Five of the clan's own fittings, at +15% and fitted in 2 days.
    - Trading post ×0.9, through the same sale code as the Intrepid (crew share, payroll).
  - **The den** (`land()`):
    - Clearance is rolled once per system visit and both flags reset on the next fold.
    - Refused, a den picket (gunboat, corsair or marauder) opens as a hail, demanding 25–40% of the hold.
  - **Helm:** a patrol station leaves 30% of its system's raiders (`lanePirateActivity` stays the raw figure that placement uses).
  - **Jobs** (`src/sim/outpostjobs.ts`):
    - Contracts carry `postedAt` and `turnInAt` (outpost ids; none means the Intrepid).
    - Passenger runs: 6–40 passengers, sized to 30% of the hold, at 140 cr each + 350 cr/ly + 1,500 cr. One on the Intrepid's board at a time.
    - An outpost's board fills with up to 2 jobs when you land, at most every 60 days:
      - supply runs at 1.4× pay;
      - surveys of 3 worlds within 6 ly (Covenant, Helm);
      - specimens at 1.5× the count and 1.4× the pay (Lyceum);
      - hunts for 1–2 raiders beaten after signing, at 6,000 cr each + 2,000 (Helm, and sometimes the Midshipmen).
- **Build order:**
  1. Placement, the setting and map markers.
  2. Landing at outposts and the Outpost panel (fuel, shipyard, the Corsair).
  3. Den clearance and the reputation rules.
  4. Outpost jobs and passenger runs.

## Specimen jobs (AW-242) **[DECIDED 2026-11-11]**
- The Meadow starter job stays. After it, the Lyceum posts specimen jobs one at a time.
- **Feasible only:** a job is posted only for a species that lives on worlds the Intrepid knows, in enough numbers to fill it.
- **Fauna:** creature jobs appear only if the rover's current gear gives at least a 50% capture chance against that species.
- Pay scales with rarity and distance.
- **As built** (`src/sim/specimenjobs.ts`):
  - "Known worlds" are living worlds in charted or visited systems that the current ship can land on.
  - The Lyceum wants twice the plant sites the job needs (counted exactly), or three times the animals (estimated from regions).
  - Plant jobs ask for 2–6 samples and animal jobs for 1–3, fewer for rarer species.
  - Pay is 1.8× the counter price, plus 300 cr per light-year to the nearest world, plus 1,500 cr (2,500 for animals). A species not yet catalogued also earns the first-specimen bonus.
  - Specimens of the species from any world count. Land species only for now; sea life could follow.
  - At most one job at a time, and none if the Lyceum is hostile.

## Surface Creatures (AW-215, AW-216, AW-217) **[DECIDED 2026-11-03]**
Unintelligent animals of the land and seas, collected as specimens like plants. Code: `src/data/creatures.ts` (27 species), `src/sim/creatures.ts`, gear in `src/data/vehicleWeapons.ts`.

- **Where they live:**
  - Only on living worlds; land animals stay out of exotic seas, and sea creatures meet only the boat.
  - Each world has 3–5 land species and 1–2 sea species, and each region holds a few individuals (more with plentiful life).
  - Placement uses its own random streams, so no seam or plant moved.
- **Temperaments:** *skittish* (runs from the vehicle), *docile* (ignores it until it's shot at), *territorial* (defends its patch) and *hostile* (hunts within its sense range).
- **Hunters:**
  - Never on the Meadow, named worlds, the home systems' easy worlds or anywhere in the home systems.
  - Never with Hostile life set to None.
  - Never within 2 hexes of the freighter, and no fight starts there: the ship is always safe.
- **Badlands:** an uncharted living world ruled by apex predators (15% of uncharted living worlds, 30% on Plentiful). Hunters dominate, and four Badlands-only species (shriek pack, blight mantis, razorback ravager, hollow king) are worth the most at the Lyceum.
- **Roaming:** as time passes on the surface, creatures within 14 hexes move: hunters close in, skittish ones flee, the rest wander near home. Wandering uses its own dice, so it never shifts storms, prices or finds.
- **Seen (AW-225):** every creature standing on swept ground anywhere on the world is on the map and in the sidebar list. The map shows a paw on a dark disc in the temperament's color (green docile, white skittish, yellow territorial, red hostile), ringed by rarity like the plants. The pixel portraits are in the selected-plant and selected-creature panels.
- **Attempts, as odds (AW-225, replacing the round-by-round chase and its playback):**
  - Clicking a creature shows the odds, the energy it should take against what the rover can spare (the drive home plus 15% of a charge, at least 8, is kept back), the time, the gear used, and for hunters the chance someone is hurt and the chance the rover is wrecked if it fails.
  - The rover stays where it is. If it works, the energy it took comes off the cells. If it fails, the rover is left with just enough to get home.
  - **Chases (skittish and docile):** creature speed against the rover's motors, the gear's reach, and nets for the big ones. A runner as fast as the rover gets away about half the time from a stock prod; motors and the tangle cannon make it near-certain.
  - **Fights (territorial and hostile):** shots needed (gear damage, aim from the science officer) against how many rounds the hunter spends biting once it closes (reach buys free rounds), set against the rover's plating and armor.
  - **Short energy:** if the job should take more than the rover can spare, the odds fall with the shortfall.
  - **A hunter catching the rover mid-job** is settled the same way, at once. A failure stops the drive with just enough energy to get home.
- **Taken alive (user's rule):** a creature brought down is stunned. In a capture it goes into the sample cases if there's room. Otherwise it lies where it fell as a pickup for 30 days.
- **Room for samples [DECIDED] (AW-269):** the crew won't take a sample, plant or creature, that the ship's containment racks couldn't hold once it's home, counting everything already in the field. There's no way to release one to make room: out of space is out of space. **Recharge** at the ship also hands the samples over to the racks, so a sample run needn't stow the rover.
- **Disabled, not destroyed (user's choice):**
  - A rover whose plating is torn through can't move, and its cargo and samples are lost.
  - The crew takes a heavy injury (AW-214).
  - The ship must recall it, and its gear stays offline until the Intrepid's yard repairs it (2,500 cr, part of the repair bill).
  - Ordinary plating damage is patched while the cells recharge at the ship.
- **Specimens:** the shared slots (user's choice), with large creatures taking two. They sell at the Lyceum for 1.4–12 times a plant's price, earn the new-species bonus, and appear in the compendium's Fauna tab.
- **Gear (AW-217):**
  - Every rover carries a stun prod (user's choice): 1 hex, weak, 0.6 energy a shot.
  - Lyceum: net launcher (7,000 cr, 2 hexes) and tangle cannon (16,000 cr, 3 hexes, holds far better). Nets take a hunter only once it's worn down to 40%.
  - Midshipmen: stun gun (9,000 cr, 3 hexes) and rover laser (20,000 cr, 4 hexes, the hardest hitter, 2.2 energy a shot).
  - Diggers: rover armor (10,000 cr, +30 plating and a quarter off each bite). The existing uprated motors now also set chase speed.
  - Gear mounts on the boat too.
- **Perks:** Fauna Handler (science) makes creature injuries one step lighter. Science level sharpens aim.
- **Bots:** they rarely land on living worlds. Across 12 careers, a handful of fights and two wrecks; the career report stays within noise.

## Crew Injuries (AW-214) **[DECIDED 2026-11-03]**
Officers can be hurt; the captain stays on the bridge. Code: `src/sim/injuries.ts`.

- **Severity:** a *minor* injury costs one working level (about a week), a *serious* one three (three to four weeks). A *critical* one takes the officer off duty: no level, perks or talent.
- **Deadline, not dice (user's choice):** a critical injury starts a clock of 30 days, plus 4 per medic level above 1. The Intrepid's surgeons stabilize the patient at docking, and a medic with the **Surgeon** perk does it aboard after two days (not on themselves). If the clock runs out, the officer dies, the post empties and a deck volunteer waits at the hiring hall.
- **Stacking:** a new injury never softens an old one; two serious injuries make a critical one.
- **Healing:** about 6% faster per medic level, twice as fast with **Stabilize**, and twice as fast while docked. With no medic, healing is slower.
- **Causes:**
  - Drilling incidents hurt someone on the field team (engineering or science): 8% of breakdowns, 12% of storms, 20% of quakes.
  - Raider hits: the chance per volley is twice the share of hull lost, capped at 60%. Being overwhelmed hurts someone badly. **Combat Medic** makes battle injuries one step lighter.
  - Hostile creatures (coming with the creatures work).
- **Bots:** across 12 sixty-trip careers, about 30 injuries per career (mostly minor), 0–6 critical, and one death in all (the bots don't rush home). The career report stays within noise.

## Starting Clan Perks **[DECIDED: built in AW-146, finished in AW-21]**
Your starting clan shapes the early game. Every perk is small but felt, and each has a matching cost so no choice is free. The text lives in `src/data/clans.ts` (shown on the new-game screen); the numbers are `ClanMods`.

| Clan | Perk | Cost / friction |
|---|---|---|
| **Exchange** *(user's idea)* | Loan interest halved; sell 3% better | The Exchange's brokers add 5% to your plicite, and a missed payment carries a double late fee. *(Rebalanced in AW-174: the old fuel discount made it the strongest clan.)* |
| **Helm** | Fold-drive refits 15% faster; the three nearest uncharted stars come scanned | Helm colors draw raiders: pirates hail you 20% more often *(stands in for enforcement jobs, which don't exist)* |
| **Midshipmen** | 10% off Midshipmen gear; start with a seasoned (level 3) Midshipman engineer | Fussy about maintenance: equipment upkeep costs 20% more |
| **Diggers** | Drill rate +15%; the Diggers' assay office passes you a rich, unknown, drivable seam on a scanned world each year, the first at launch, the rest at the first docking a year after the last (`src/sim/leads.ts`) | A 5% tithe on platinum and plicite sales |
| **Lyceum** | Orbital scans and surveys take half the time; specimens sell for 15% more | Lyceum researchers' berths take 10 t of hold |
| **Covenant** | The Covenant's first errand is waiting at launch (the Awaken trail starts early); shore leave lifts spirits 50% faster | Research projects (the Archive's work) cost 10% more |
| **Freebooters** | Black-market fuel 10% cheaper; 3,000 cr more to start | No help from Helm's small operators' fund; Helm (−20) and the Exchange (−15) start out cool *(smuggling jobs don't exist yet)* |

Every clan's own officers start 10 loyalty higher, and the clan itself starts at +25 standing. Balance: `CLANS=1 npx vitest run tests/clans.report.test.ts` compares the clans with the same careers played clanless.

## New-Player Experience **[DECIDED 2026-10-21]**
"A single bad run shouldn't ruin you when you're starting out."
- **Home systems:** the three charted stars nearest the Intrepid. In the lore, the first scouts explored them thoroughly.
  - Gentle K/G stars, with no flare stars next door.
  - At least two calm landable worlds each, with low weather and tectonics.
  - Modest, mostly shallow seams.
- **Scout records:** every body in the twelve charted systems starts scanned, and the home worlds start fully surveyed. You know what you're getting into.
- **The Meadow:** a small living world in the nearest home system. It's the gentle first landing, with flora to sample.
- **Starter contracts:**
  - Exchange: deliver 60 t of iron-nickel ore (4,500 cr, about 2.5× market).
  - Lyceum: 4 flora samples from the Meadow (5,000 cr).
  - Helm: finish the scouts' charts with two detailed surveys (3,500 cr).
- **Ongoing:** recurring delivery contracts at 1.3–1.6× market value, with deadlines.
- **Safety net:** Exchange fuel credit, so a broke captain is never stranded.
- **Measured:** a bare ship's first three trips are profitable 92% of the time, with a median of about 17k cr. Losses come from straying beyond home early.

## Map Painting **[DECIDED 2026-10-21]**
Some players love marking off what they've done, and everyone benefits from "hey, you already looked there."
- **Surface:** every tile swept by rover sensors is remembered. Unswept tiles show as dim orbital imagery, and swept tiles in full color. Regions show an explored %.
- **World:** regions visited, surface explored %, scanned and surveyed status.
- **System and star map:** progress arcs that fill as you scan, land and explore. Home systems and contract targets are marked.
- **Revisit recap:** landing somewhere you've been shows what's known: explored %, deposits known, reachable tonnes left, unsampled flora, and a "looks worked out" warning.

## Compendium **[DECIDED 2026-10-21, inspired by Stardew Valley's museum]**
A permanent record of everything found, measured against the whole game catalog, so completionists always know what's left.
- **The catalog is fixed and authored** (`src/data/catalog.ts`), not procedurally named, so the collection is finite and meaningful:
  - 32 flora species, tied to climate bands (cold, temperate, warm), with rarities.
  - 16 mineral specimens, each tied to a host ore and turned up while drilling. Two plicite specimens double as Awaken clues.
  - The 8 ores themselves.
  - Artifacts arrive with ruins (M5).
- **Collecting:**
  - Living worlds draw 3–6 species from the climate's pool, weighted by rarity.
  - Drilling has about a 3.5% chance per hour to turn up a specimen from the host ore.
  - A duplicate specimen sells to Exchange collectors (150–1,500 cr by rarity).
- **UI:** an overlay (B key, or the top-bar button). Found entries show where and when; unfound entries show a silhouette, rarity and a hint.
- **Next:**
  - A unique pixel sprite per entry, batch-generated through the art pipeline.
  - **[PROPOSED]** Lyceum milestone rewards at 10, 25 and 50 entries (research unlocks, rare gear), like Stardew's museum rewards.
  - **[PROPOSED]** A display room aboard the Intrepid.
  - Grow the catalog toward 150+ entries with fauna, more minerals and artifacts.
