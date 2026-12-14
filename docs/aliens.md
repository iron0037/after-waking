# Aliens (M6: AW-9, AW-279)

The Verge's alien peoples: who they are, how you find them, how you talk to them, and what they mean for the endings.
Settled 2026-12-03 with the user unless marked **[PROPOSED]**. Species seeds come from docs/lore.md.

## The shape of it **[DECIDED]**

- **An option, on by default.** "Alien civilization: on/off" is a universe setting, packed into the seed like the
  others, so a shared seed meets the same aliens.
- **One species, one outpost per playthrough.** The game has several scripted species; the seed picks one, and it
  has a single outpost in one far system. Contact stays rare and big, and each run offers something different.
- **Doors can stay shut.** Not every playthrough offers every ending (like Infamy without a den). A species can
  be stubbornly hostile, with nothing good to be had from it.
- **Beaten by aliens is not game over.** Their ships cripple rather than destroy: they strip the hold (maybe a piece of
  gear, to study) and leave you drifting at their system's edge with dead drives. The existing rescues take over
  (Helm's tug, the Exchange's tender, a Freebooter tow for an outlaw).
- **No alien crew in this work.** Alien crew after first contact (game_design.md) is a separate idea ticket (AW-318).
  The robot species can never serve aboard: **no androids or AI crew, ever.**

## Finding them **[DECIDED]**

With 16–40 stars, an adventurous captain stumbles on them; no star-map search zones are needed. The difficulty is in
three steps, each using verbs the game already has:

| Step | How | Difficulty |
|---|---|---|
| **The star** | One of the far, uncharted stars. Arriving makes it obvious: their ships on the system view, a hail you can't parse | Exploration, or a hint |
| **The world** | An orbital scan shows "an artificial signal" on one body | Scan the system's worlds |
| **The region** | A detailed survey of that world marks the region; landing there finds the outpost | One survey |

**Hints** nudge toward the star and are never required. Each suits a different play style:

- **A rumor:** a bar or a long shore leave gives a direction ("past [star], toward the dim end of the sky").
- **The Covenant's listeners:** they name a star or two.
- **The Lyceum:** specimens out of place (flora or fauna that doesn't belong where you found it) point the same way.
- **The Freebooters:** wrecks of den ships that went too far out. These fit a hostile species.

## Talking to them **[DECIDED]**

- **Understanding** is a 0–100 score per species, separate from reputation (which says whether they like you).
  - **It rises with** each contact (faster with a strong comms officer), the Xenolinguist perk **[PROPOSED]**, and
    Lyceum research on recordings you bring back (like atmospheric readings).
  - **It unlocks** conversation topics, in the planned posture-and-topic dialogue (game_design.md), and with a
    willing species, eventually a pacified one.
- **Reputation** works like a clan's: actions raise or lower it, and each species wants different things (below).
- Understanding a language far enough can yield a Covenant clue: lore.md plans for alien languages to "contain distorted
  Earth roots".

## The species

| Species | Wants | Built on | Comes in | Order |
|---|---|---|---|---|
| **The remnant**: a fractured people who lost their history | Relics of their own past, found as ruins on surfaces | Surface exploration, sites, the compendium | Friendly, curious | **1st** |
| **The strip-fleet**: nomads who strip worlds and move on | Tribute (plicite, ore) and respect won in battle; often never satisfied | The market, combat | Hostile; can be stubbornly so | **2nd** |
| **The custodians**: machines | Rules followed (see below) | Surveys, scans, landing | Neutral | 3rd |
| **The promise-keepers**: a slow mineral people | Promises kept: delivery deals with deadlines; breaking one is grave | Contracts | Polite, exacting | Later |
| **The hive**: every ship a cell of one body | Living specimens; certain worlds left unmined | Specimens, drilling | Confusing | Later |
| **The Quiet**: advanced, almost silent | Patience: visits spread over time, no violence. Piracy counts against you | Time, standing | Barely speaks | Later |

Some things please any species: holding fire, returning their lost ship, sharing star charts, carrying their envoy.

### The custodians **[DECIDED in spirit]**

Neutral machines that monitor and maintain things. They tend worlds nobody lives on and log what you do.

- **The sharp player's joke:** they speak in the Intrepid's own maintenance protocol, know the ship's schematics, and
  call the Intrepid "the unit". Lore.md already plans ruins that match the Intrepid's schematics.
- **For everyone else:** eerie, polite machines.
- **For a Covenant captain:** a dossier clue.
- **The rules they follow** are for you to work out. **[PROPOSED]** For example: they object to drilling certain worlds,
  or to landing during their survey cycle.
- **Never crew.** They are not a punchline in the game. The joke is meta, and it's the simulation's.

## A New Home: the friendly ending **[DECIDED]**

If a species thinks well enough of you, they tell you of a world fit to live on (a garden), and grant the technology or
resources to bring the Intrepid into orbit around it. That solves what the Return couldn't: the Intrepid is about
10,000 freighters' worth of mass, far too heavy to fold on human means. This replaces the design doc's separate
Relocate and Accord endings.

**[PROPOSED]**
- **The steps:** high understanding and reputation, a test from the species (its "wants" at their hardest), finding and
  surveying the world they name, then the council.
- **The council:** a political price. Enough clans have to back it, while the Covenant warns it's a trap.
- **Who offers it:** only a species willing to. The remnant does; the strip-fleet never does.
- **The finale:** a cinematic like the other endings.

## The hostile clock and the bad ending **[DECIDED in principle]**

When the strip-fleet is rolled and the time-pressure setting is on, they hunt for the Intrepid.

- **Fold wake (from game_design.md's pressure sources):** every fold leaves a trace, and folds near home leave
  the loudest. Rushing around the map is fast but loud, so the clock is in the player's hands.
- **The escalation:**
  1. Scout sightings on the star map, closer each month.
  2. Helm warnings and the council's worry in the journal.
  3. Scouts met in the charted systems.
  4. A final warning.
- **Pushing it back:** fold less, drive off scouts, feed Helm warnings, or pacify the fleet on a roll where that's possible.
- **The bad ending, Shattered Dreams [DECIDED]:** if they reach the Intrepid, they strip it, as they strip worlds: its plicite,
  reactors, hull plating and machinery. Two million people survive in a gutted, powerless hulk, scattered across the
  clans' outposts and the handful of ships still flying, yours among them. The career ends with a short cinematic and
  the career report.
- **Timing:** how aggressive the timeline is comes from the difficulty preset, or the player sets it (game_design.md, Difficulty).

## Build phases

1. **First contact (AW-279), built 2026-12-03:** src/sim/aliens.ts, src/data/aliens.ts, src/ui/screens/AlienHub.tsx.
   - **Names (proposed):** humans call them the Remnant and their outpost the Echo (not the Lantern: that's a star, and a den); they call themselves the Velesh,
     learned at understanding 15.
   - **Topics:** Greeting (0), Names (15), Trade (25, and charts), Their past (45), The fragments (65, phase 2's hook),
     The Intrepid (85).
   - **Understanding (reworked in AW-327, 2026-12-10, below):** the original meter (a click per conversation) proved
     shallow in play.
   - **Trade:** their plicite at 1.6× the Intrepid's price (up to 30% off as they warm to you), sold from the first
     landing so nobody is stranded. Charts of every visited system they haven't seen: +1 reputation each.
   - **Hints:** a week's shore leave at an outpost (50%), docking at the Intrepid after 60+ days away (25%), the Covenant
     once you hold a clue, and specimens sold from within 8 ly of their star.
   - **Still to do:** art for the Echo (surface sprite and screen header) and the Remnant's envoy: done (outpost-remnant seed 6, remnant-envoy seed 1).

   The original plan:
   - The setting (on by default) and the remnant species.
   - Its far outpost, found star, then world, then region.
   - The hints.
   - The outpost on the existing outpost screens with alien flavor: trade, and their own goods.
   - The understanding meter, and first conversations.
1b. **The phrase puzzle (AW-327), built 2026-12-10 [DECIDED]:** talking is reading them.
   - **Their language:** 30 glyph-words (src/data/aliens.ts). The glyphs and colors are seeded per universe; the meanings are fixed.
     Each topic has 3–4 phrases, 20 in all. A phrase is a run of words plus a line of context (a gesture, an object).
   - **A conversation:** pick what the phrase means from three readings. A right reading teaches its words (known words
     show translated from then on), leaves a recording and gives +1 rep. A wrong reading is crossed out for next time and teaches nothing.
     Understanding every phrase of a topic tells its story (+2 rep).
   - **Understanding** is the share of the 30 words known. The topic thresholds are unchanged.
   - **The comms officer** rules a wrong reading out 8% of the time per level, up to 60%.
   - **Patience:** 4 attempts, each taking 6 hours, coming back at 1 a day. "Wait with them a day" passes the time.
   - **The Lyceum** pays 400 cr a recording and works out a word for every two.
   - **Journal:** the "The Remnant" page (later "The Velesh") lists the words known.
   - **Old saves:** raised topics count as told.
2. **A New Home (AW-312), decided 2026-12-10:** understanding stops at 45 and 65 until deeds are done out in the Verge.
   Relic ruins lie on 3–5 worlds within about 10 ly of their star. Their test is a relic from their dead homeworld. They then
   name a garden world. A **majority** of the clans must approve at the council (try it and see), with the Covenant warning
   it's a trap. Then the ending and its film. Also: the remnant's wants (relics on surfaces), its test, the named world, the council, and the ending
   with its cinematic.
   **Built 2026-12-10** (src/sim/newhome.ts):
   - **Places (seeded):**
     - Three colony worlds a stock ship can land on, within 10 ly of their star (widening if the Verge is sparse).
     - The homeworld at the farthest uncharted star with a world only better gear can land on.
     - The garden: the kindest terrestrial or ocean world outside the home systems.
   - **The colonies:** telling "Their past" makes them ask about the colonies and name the stars. A standard scan shows the
     ruins and the region. On the surface a teal ✕ marks the site; the rover digs (4 hours).
   - **Relics** go back at the Echo (Relics tab): each tells a piece of their history in a story card, +8 rep
     (+15 for the homeworld's).
   - **The gates:** "The fragments" needs 1 relic returned and "The Intrepid" all 3 colony relics. The Lyceum only works out
     words of open topics.
   - **Their test:** once "The Intrepid" is told and the colonies are home, they ask for the homeworld relic. Its return names the
     garden; a detailed survey confirms it.
   - **The council:** aboard the Intrepid. A clan votes yes at reputation 20 (friendly); the Covenant always says no.
     Passing needs a majority (4 of 7). A failed vote can come back after 30 days.
   - **The ending:** "newhome", with ending text and the career report's relics and council rows.
   - **Still to do:** the film and the card art (AW-328).
3. **The strip-fleet (AW-315):** hostile contact, crippling rather than destroying, the clock and the bad ending. Needs the
   time-pressure setting (AW-314); the difficulty presets are AW-313.
   **Built 2026-12-12** (src/sim/stripfleet.ts). Decisions from the user:
   - **The species roll** happens at the new game and is packed into the seed: never the fleet for an Ensign, even odds from Lieutenant
     to Captain, three in four for an Admiral. Older seeds keep the Remnant.
   - **The hunt's length:** a normal pace reaches the Intrepid in about 12 / 8 / 5 / 3 years (Relaxed, Standard, Tight, Brutal).
     Measured with the bot: Standard 7.7–8.0 years, Brutal 2.9–3.4.
   - **Pacifying:** tribute plus respect. About one fleet in three is stubborn, and tribute only buys time.
   - **The ending:** ending text, a card and a film (src/data/ending-shattered.json).

   Details:
   - **Their star:** a far uncharted star with no outpost. They have no landing outpost: a net of ships works a solid world, drawn
     on the system view. A universe with the fleet has no Remnant (no Echo, no Velesh, no A New Home).
   - **Every meeting is a demand:** half the hold. They don't talk. A **reaver** (260 hull) meets you at their star every visit
     until they're pacified. **Scouts** (cutters, 140 hull) wait in the charted systems once the hunt reaches stage 3, 30% of arrivals.
   - **Paying** counts as tribute; with an empty hold they attack.
   - **Losing or striking:** the whole hold, a 30% chance of a piece of gear cut out, dead drives, and the hull left at 10%. Helm's tow
     and the yard's repairs take over.
   - **Winning:** they scuttle, no prize. Respect: 2 per reaver beaten (1 if driven off), 1 per scout (0.5 if driven off).
   - **Pacified** at 60,000 cr of tribute (by value at the Intrepid's prices) and 3 respect. The fleet stands down and the hunt stops.
     At their star, "Offer tribute" jettisons the hold's ore and plicite toward the net.
   - **The hunt** (time pressure on): 40% from time, 60% from fold wake. A fold's wake is louder near the Intrepid (by the fold's
     midpoint, 0.5–1.5×).
     - **Stages:** at 30% Freebooter sightings, with a pulsing scout marker on the star map that closes in, and a hunt meter. At 50%
       Helm's warning and the council. At 70% scouts in the charted systems. At 90% the final warning.
     - **Pushing back:** a scout beaten or driven off −4%, each scout reported to Helm at docking −2%, tribute −0.4% per 1,000 cr.
   - **Shattered Dreams:** at 100% the career ends at the next action (after any fight), with its text and the career report.
   - **Not yet:** hints toward their star (the Freebooters' wrecks), the film and ending card, and the custodians and the rest
     (AW-316, AW-317).
4. **The custodians (AW-316).**
5. **The rest (AW-317):** the promise-keepers, the hive and the Quiet.
