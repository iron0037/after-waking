# Travel, Planetary Access and Vehicles — Draft 1

> **[DECIDED]** = settled in conversation. **[PROPOSED]** = my suggestion. **[TUNE]** = a number to settle in playtesting.

## 1. Two Scales of Travel

### Between stars: fold **[DECIDED]**
- Instant. Choose a destination on the star map, see the cost, confirm. There's no interstellar flight segment.
- **[DECIDED] You arrive at the system's edge, around the orbit of the outermost planet, and work your way in.** Folds can't start or end deeper than that. This avoids any physics fiasco and makes every system feel like an expedition inward. Outer worlds are on the way in; the inner system is the destination.
- Real distances are kept, so the inner worlds are short hops and the outer system is long hauls. Real-time duration from the edge to the star (15 s? 60 s?) and cruise speed are both **[TUNE]**.
- The Intrepid sits in interstellar space with no gravity well nearby. You fold right up to it, which makes returning home quick.

### Within a system: real-time flight at 0.25c **[DECIDED]**
- The drive is an Archive technology (see lore.md). It explains reaching 0.25c with no months of acceleration. Covenant members dislike that you use it.
- Real distances turn into game-time costs:

| Trip | Distance | Game time at 0.25c |
|---|---|---|
| Planet to its moon | ~0.003 AU | ~6 seconds |
| Inner planet to neighboring planet | ~0.5 AU | ~17 min |
| Inner system to Jupiter-like orbit | ~4–5 AU | ~2.5 h |
| Cross a system to a Neptune-like orbit | ~30 AU | ~17 h |
| Outer belt / far companion star | 100+ AU | ~2–3 days |

- **Time compression [PROPOSED]:**
  - The game clock runs at about 1 game-hour per real second while cruising, and slows to real time near bodies and during encounters.
  - "Engage" auto-flies to a clicked target and stops automatically if something is detected.
  - A long crossing takes about 15–20 real seconds and never minutes.
- **Encounters at 0.25c [PROPOSED].** Nothing can fight at a quarter light-speed. Detection triggers an *interdiction choice*: drop to combat speed, run, or hail. Small sensor-range ships can slip past; big ones can't.

### Fuel **[DECIDED: linear to start, then tune]**
- One fuel, **plicite**, as in Starflight.
- **Fold cost** = `k × ship_mass × distance_ly`. It's linear in both.
- **Drive tier sets the max distance of a single fold**, so upgrades still expand your reach, which exponential costs would otherwise do.
- **In-system flight** uses a small amount of fuel per AU **[TUNE]**. Cruise speed starts at 0.25c and is also **[TUNE]**. Time spent there matters mainly against the clock and for crew fatigue (if we add fatigue).
- **The Intrepid at linear cost.** Its mass is roughly 10,000× a freighter's, so even a linear fold to a candidate world needs a stockpile measured in campaigns, not cargo holds. That's still a good long-term goal. If testing shows linear scaling is too forgiving, we can use mass × distance^1.5.

## 2. Planetary Access: no more landing on gas giants

Each body has an **environment profile**, and each vehicle has **ratings** against it. If the ratings don't meet the profile, you can't go, or you can go at a stated risk.

### Environment factors
| Factor | Range | Gates |
|---|---|---|
| Surface type | Solid · Liquid · Ice crust · No surface (gas/ice giant) | Which vehicle can be used at all |
| Gravity | 0.01g – 3g+ | Freighter landing/lift-off thrust. Rover suspension. Microgravity means no driving. |
| Atmosphere pressure | Vacuum – 100+ atm | Hull pressure rating |
| Temperature | −230 °C – 900 °C | Thermal rating |
| Chemistry | Inert · Toxic · Corrosive (acid) | Seals, coatings |
| Radiation | Low – Lethal | Shielding; crew exposure time |
| Weather | Calm – Superstorm | Landing windows, surface time limits |
| Tectonics | Stable – Volcanic | Quakes, lava, hazard events |

### Body classes and how you interact with them
| Body | Freighter | Surface operations |
|---|---|---|
| **Rocky world** (Earth- or Mars-like) | Lands if rated | Rover |
| **Ocean world / liquid seas** (water, hydrocarbon, acid) | Lands on shore or a platform | **Boat**; later a **submersible** |
| **Ice world** | Lands if rated | Rover with ice treads. With a drill and submersible, the subsurface ocean (Europa-like, late game). |
| **Hothouse** (Venus-like) | **Locked** until pressure, heat and acid tech | Rover with full sealing (late game) |
| **Volcanic / lava world** | Lands on stable crust if heat-rated | Rover; timed exposure |
| **Super-Earth (high gravity)** | Lands only if thrust lets it *take off again*. The game warns you clearly. | Heavy-suspension rover |
| **Gas / ice giant** | **Cannot land.** Atmospheric **skimming** harvests gases (H₂, He-3, exotics) at hull-stress risk. | **Probes:** atmospheric probes for readings, rare compounds and floating life. Probes are lost past their crush depth. |
| **Asteroid / tiny moon** | **Docks and anchors.** No rover driving in microgravity. | Freighter mining laser; EVA team for artifacts and samples |
| **Star** | Late-game **corona skim** for rare isotopes; high risk | — |

### Atmospheric probes v1 **[DECIDED 2026-10-24]** (AW-16)

The code is in `src/sim/probes.ts`, with content in `src/data/probes.ts`.

- **Equipment:**
  - The Lyceum's **probe bay** (25k cr, delivered with 3 probes aboard, AW-342) carries 3 probes and reaches the deep layers.
  - The **pressure-rated racks** (35k cr) carry 6 and reach the abyss.
  - Probes cost 2,500 cr each and are reused when they come back.
- **The dive:**
  - In orbit of a scanned gas or ice giant, choose a depth band: cloud tops, middle decks, deep layers or the abyss.
  - The science officer flies 1–3 decision points on the way down: a storm band, lightning, a rich layer, a pressure spike or icing. Each choice trades risk for haul or time.
  - Then the link fails, and a mechanical ballast timer brings the probe up. Nothing aboard thinks for itself.
  - **Outcomes:** recovered, damaged (half the haul) or lost.
  - **Skill:** each science level trims risk, to 40% of the base at best, and adds 3% yield.
- **Gases:** methane, deuterium, xenon and helium-3. Thin markets mean a few tonnes move the price.
  - Gas giants run richer in helium-3 deeper down; ice giants are methane-heavy.
  - Each giant's richness (0.6–1.4) is fixed per world.
- **Economics** (simulated at science level 1, before market saturation):

  | Depth band | Net per dive | Loss rate |
  |---|---|---|
  | Cloud tops | ~0.25k cr | 7% |
  | Middle decks | ~1k cr | 10% |
  | Deep layers | ~1.9k cr | 22% |
  | The abyss | ~2.5k cr | 36% |

  A few dives add roughly half a mining trip, with real variance.
- **Generation:** world generation draws only from ore types (`ORE_IDS`), so adding gases didn't change any existing world.

### Atmospheric probes v2 **[DECIDED 2026-10-24]**

- **Probe work on the job board.** Once a probe bay is aboard, the board always carries one probe job. It is either:
  - **an atmospheric survey:** dive a named giant within one fold to a depth band and bring the probe back. Pay is 1.5k / 3.5k / 6k / 9k cr by band, plus 250 cr per ly.
  - **or a gas delivery for the clan that wants that gas:** deuterium for the Lyceum, xenon for the Midshipmen, helium-3 for the Exchange, methane for the Diggers. These pay above market and avoid the thin gas markets.
- **Readings.** A returning probe profiles every band it passed through.
  - The Lyceum buys each giant-and-band profile once, at 600 cr × the band's depth number. That's up to 6k cr per giant, so the incentive is to dive many giants rather than repeat one.
  - Until a giant is charted, the dive planner shows estimates based on an average atmosphere. After the first returning probe, it shows exact values.
- **Floating life.** Four drifting species (cloud drifter, storm kelp, lantern siphon, abyssal bloom) live in giant atmospheres.
  - **Living and dead giants (AW-197) [DECIDED 2026-10-31].** About 45% of gas giants and 30% of ice giants hold life, fixed for the universe.
  - **Catch rates:** a probe back from a living giant brings up a floater 18% of the time from band 3 and 33% from band 4, half that on ice giants. Dead giants never do.
  - **What you know:**
    - **Unscanned:** "Unknown".
    - **After an orbital scan:** a hint, "Organic haze in the clouds" or "No haze seen from orbit". Living giants show haze 75% of the time (90% with sensor tier 2+); dead ones show it 18% (8%).
    - **After a probe back from band 2 or deeper:** settled, "Organics in the deep layers" or "Sterile below the clouds".
    - **After a catch:** "Confirmed: <species>".
  - **Where:** they come up in about 8% of returning deep-layer dives and 15% of abyss dives on gas giants, half that on ice giants.
  - **Value:** they sell for 4–8× a plant sample, plus the usual new-species bonus.
  - **Compendium:** they're cataloged as flora, so they fill entries there.
  - **Generation:** their climate list is empty, so no surface ever grows them and world generation is unchanged.

### Probes and remote operation **[PROPOSED, lore fit]**
- No AI means no autonomous drones. Probes are **remote-piloted by your Science officer**, so crew skill sets how deep they go, how much they recover and whether they survive.
- That keeps the human-only rule and gives Science a hands-on role.
- Probe use is a short descent sequence with decision points, not a full vehicle mode, which keeps scope down.

### Locked worlds as progression **[DECIDED]**
- Some body classes, and some *regions* of otherwise-reachable worlds (a toxic lowland, a high-pressure trench, a storm belt), start locked. Each unlock is a deliberate payoff in the progression: a new kind of place opens up.
- The UI shows locked targets, and what would unlock them, so players see the goal.
- **Prototype scope.** Rocky worlds, ice worlds and asteroids with the rover; one gas-giant probe sequence; one ocean world with the boat. More body types and compositions get added over time. The environment profile system is data-driven, so new classes are content, not code.

## 3. How Technology Unlocks
**[PROPOSED]** You don't just buy tech. You **bring back what's needed to develop it**.

**Research v1 [DECIDED 2026-10-25] (AW-15).** The first tier of every kind of gear is sold outright at the Shipyard; the top tier waits on a research project (`src/data/research.ts`). You commission a project at the Intrepid's Research tab by handing over goods (ores accept concentrate at its ore equivalent) and paying for the lab time; survey data, probe readings and star charts are requirements but aren't used up. Projects run while you fly (21–30 days), two at a time.

| Project | Clan | Unlocks | Needs |
|---|---|---|---|
| Fold harmonics | Helm | Fold coil Mk II | 8 t plicite, charts from 6 systems, 15k |
| Plicite-bit metallurgy | Diggers | Plicite-bit core drill | 25 t titanium, 4 t plicite, 12k |
| Crust acoustics | Helm | Deep-crust sounding array | detailed surveys of 10 worlds, 10k |
| Deep-atmosphere modeling | Lyceum | Pressure-rated probe racks | 2 readings at depth 3+, 1 t helium-3, 12k |
| Modular pod frames | Exchange | Cargo pods | 30 t titanium, 30 t copper, 10k |
| Compact fusion cells | Midshipmen | Fusion cell pack | 15 t uranium, 3 t deuterium, 12k |

Gear already fitted stays fitted. Later projects can open new tech (sub-ocean sonar, corrosion coatings) the same way.

- Projects at the Intrepid (e.g. "pressure hull mk II") need specific resources, samples or survey data, plus money.
- Each project is run by a clan: Midshipmen for ship systems, Diggers for mining gear and rovers, Lyceum for science and medicine, Helm for sensors and navigation, and so on. That links tech to reputation.
- In lore, every project is humans slowly deciphering the **Archive**, the AI data dump. The Covenant opposes each one.
- Your discoveries become the gate on progress. Finding acid-resistant microbes on a toxic moon could unlock corrosion coatings, which open up hothouse worlds.

## 4. Vehicles
| Vehicle | Role | Upgrade paths |
|---|---|---|
| **Freighter** | Folds, flight, landing, skimming, docking, mining laser | Drive tier (fold range), hull ratings, cargo, sensors, weapons/shields, scoop, bays |
| **Rover** | Solid surfaces | Treads/suspension, environment seals, armor, cargo, sensors, stun device, range |
| **Boat → Submersible** | Liquid surfaces → depths | Hull pressure rating, sonar, sample arm, cargo |
| **Probes** (consumable) | Gas giants, deep oceans, hazardous scans | Crush depth, sensor suite, sample return |
| **EVA team** | Asteroids, derelicts, ruins too tight for vehicles | Suits (radiation, thermal), tools |

**The freighter lands [DECIDED].** Its hull ratings decide which worlds it can set down on. **Later:** as tonnage grows, large freighters lose the ability to land on high-gravity or thick-atmosphere worlds, and need a **dropship** that carries vehicles and cargo between orbit and surface. Two benefits: growing bigger has a tradeoff, and the dropship becomes its own upgrade path.

**Bay capacity [PROPOSED].** The freighter's vehicle bay has limited slots. Choosing rover, boat or extra probes before you fold becomes a real decision.

**Boat v1 [DECIDED 2026-10-25] (AW-17).** Ocean worlds are about three-quarters sea in island chains; the ship lands on an island. The survey boat (Midshipmen) launches from a ship standing at the water's edge, sails open water only, dredges seabed deposits, samples sea life, and can carry the rover to put it ashore elsewhere (the boat waits, moored, until the rover boards again). Seabed deposits and sea life come from their own random streams, so land sites never moved, and the first scouts never worked anything at sea. The rover and boat are both carried; one is driven at a time.

**Boat follow-ups [DECIDED 2026-12-16] (AW-369 to AW-372).** One "Launch boat" button: the rover always rides on deck (the only cost is charging its cells too). A rover put ashore returns to the moored boat ("Return to the boat"), as Safe range already assumed. If the rover comes home overland and leaves the boat moored, Stow at the ship hops out for the boat (1.5 fuel, 3 h, the same as a recall); without that fuel, the rover has to go back and sail it home. The boat gets its own range and speed upgrades: Boat power cells (+100 energy, Midshipmen, 8,000 cr) and Uprated boat motors (25% faster, and faster chases after sea life, Diggers, 12,000 cr). Creature gear (nets, stun gun, turret laser, vehicle armor) and the reactor fast charger already served both vehicles; their names and descriptions now say so.

**Amphibious rover [DECIDED 2026-12-16] (AW-376).** Supersedes the boat above. The survey boat is gone: the **Amphibious conversion** (Midshipmen, 12,000 cr, the old boat's id) lets the rover pull its wheels up and cross open water, dredge seabed deposits and meet sea life, from wherever the ship lands. The **Sealed hull** (Midshipmen, 10,000 cr, the old cryo floats' id) adds methane, nitrogen and acid seas; ammonia needs nothing extra. One set of cells, cargo, motors, armor and perks serves land and water.
- **Water costs.** Fair weather: an open-water hex takes 12 min and 1.2 energy (plains 8 and 1, rough 20 and 2.5), from real amphibians being about as slow afloat as cross-country. Crossing the shoreline adds 15 min and 1 energy each way (surf, shoals, a firm ramp, wheels up or down): the coast is the slow part, not the open water. Weather by time and place is a separate idea (AW-375).
- **Old saves.** The boat becomes the conversion; any sea kit becomes the sealed hull; everything else is refunded (paid at the old prices, less what the merged gear costs now), once. A boat left out is unloaded into the ship.
- **Art.** On water the rover draws afloat (`public/assets/rover-afloat-top.png`, built from the rover sprite by `tools/art/rover_afloat.py`), with a wake while it moves.

**Scope note.** The rover and boat share one surface engine with different terrain passability. The submersible adds a depth layer. Probes and EVA are short, focused sequences. That's three real modes in total, not five.

## 5. Surface Operations: Planets Are Big **[DECIDED]**
Starflight's instant pickup is out. Exploring and extracting take time, and that's where most of the game's years go.

### Scale
- **Each world is divided into regions** (e.g. about 20–200, depending on size). A landing explores one region, not the whole planet.
- **Survey completion is tracked per region and per world.** A completionist could spend a career on one Earth-sized planet, and the game should reward that without requiring it.
- **Orbital scans narrow the search.** Better sensors and Science skill reveal which regions hold deposits, life or anomalies, so landings are informed bets, not blind ones.

### Mining loop
1. **Prospect.** Rover sensors and core samples confirm a deposit's grade and depth.
2. **Set up a drill site.** This takes hours. Drill rating limits depth and rock hardness (Diggers sell the best gear).
3. **Extract.** This takes days. Yield per day depends on drill tier, crew skill and the deposit. Weather and hazard events can interrupt it.
4. **Process, or haul raw.** *(v1 built, AW-18: the portable refinery turns 2.5 t of metal ore in the hold into 1 t of concentrate worth 10% more, about 4 t of ore per crew hour; concentrate prices follow their ore, and delivery contracts accept it.)* **[DECIDED, AW-213: retired from the yard.]** Refining in the field was busywork: refine, mine a little more into the freed room, refine again. Ships that already carry one keep it, and the code stays in `src/sim/refinery.ts`.
   - Raw ore is heavy and low-value per ton.
   - A portable refinery turns it into concentrate, which is lighter and more valuable, but takes extra days, power and a bay slot.
   - That makes it a cargo-versus-time-versus-equipment tradeoff.
5. **Load and leave**, or stake a claim to come back. A claim could later become an outpost.

### Safe range **[DECIDED 2026-11-10]** (AW-237)
- **What it does.** A per-career switch in the rover panel, on by default (older saves too). The rover or boat won't drive anywhere it couldn't get home from: the ship, the water beside it for the boat, or the moored boat for a rover put ashore.
- **Jobs too.** Prospecting, drill setup and sampling are refused if they'd eat into the trip home. The drill stops short of the energy the trip home needs instead of running the cells flat.
- **Energy counted.** "Energy in hand" includes the Long Shifts spare pack if it's still carried.
- **Already short.** A vehicle that's already short of home may still limp homeward (any move that doesn't add to what it needs), never further out.
- **Not covered.** A breakdown while drilling, or a creature fight, can still cost energy. Fights already keep the drive home in reserve (`energyReserve`).
- **Turning it off** brings back the old behavior: drives stop where the cells run dry.
- The rules are in `src/sim/saferange.ts`. The surface screen refuses the whole drive up front, and its hover tooltip says "Safe range won't go".

### Specimens
- Track, stun and contain lifeforms. Containment needs life support matched to the specimen's environment.
- Specimens degrade over time if containment is poor, so a long expedition puts your specimens at risk.
- The Lyceum pays for specimens, and pays more for ones that are new, healthy and well documented.

### Artifacts and ruins
- Excavation is slower and riskier than mining, but artifacts feed the story, the Archive and research.

### Time cost targets [TUNE]
| Activity | Game time |
|---|---|
| Rover traverse across a region | Hours to a day |
| Prospecting a site | Hours |
| Drill setup | Hours |
| Extraction | 1–10 days per site |
| On-site processing | +50–100% of extraction time |
| Specimen hunt | Hours to days |
| Ruin excavation | Days to weeks |

**V1 simplification.** Drilling and processing are timed actions with progress bars and interrupt events, not minigames. We can add depth later if they feel thin.
