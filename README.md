# After Waking

A space exploration and trading game in the spirit of the 1986 classic *Starflight*, played in the browser.

![The opening film: the Intrepid leaves Earth, meets the anomaly, wakes under strange stars, and you take your first ship](docs/screenshots/trailer.webp)

Two million colonists aboard the generation ship **Intrepid** were bound for Kepler-186. Two-thirds of the way there, the ship passed through a space-time anomaly and came out among unknown stars. Thirty years later the Intrepid is an anchored city-ship, and its people depend on a few independent captains who fold between the stars for fuel, ore and a new home. You've just bought your first ship, and you owe the Exchange for it.

> **Status: early development, but playable from the first fold to any of four endings.** Saves may still break between versions, and the balance is still moving. Feedback is welcome.

### [▶ Play it in your browser](https://iron0037.github.io/after-waking/)

No install needed. Your game saves in that browser.

![The rover on a forested world: swept ground, plant sites, creatures, a lake and the landed freighter](docs/screenshots/surface.png)

| | |
|---|---|
| ![The star map around the Intrepid, with fold range, clan outposts and a fold plan](docs/screenshots/starmap.png) | ![A yellow dwarf's system from orbit: gas giants with their moons](docs/screenshots/system.png) |
| ![A turn-based battle with a corsair at close range](docs/screenshots/combat.png) | ![The Echo: reading the Remnant's glyph-language, one phrase at a time](docs/screenshots/remnant.png) |
| ![The crew: portraits, levels, moods and talents](docs/screenshots/crew.png) | ![The compendium's creature pages](docs/screenshots/compendium.png) |

## What you do

- **Fold** between named stars, then cross each system at a quarter of light-speed. The Verge holds 16 to 40 stars, and only some are charted. With the right array, you can fold blind into the dark between them.
- **Scan, survey and land.** Pick a region by its signal, set down, and send out the rover. Drill seams, sample plants, ferry a boat across the seas, and drop probes into gas giants. Worlds have climates, from ice caps to desert belts, and some have exotic seas.
- **Meet the wildlife.** Creatures graze, defend their ground or hunt your rover. Stun them, capture them for the Lyceum, or drive off the ones that come for you. Some uncharted worlds are Badlands, ruled by apex predators.
- **Trade and refit.** Sell at the Intrepid's Exchange and pay down your loan. Buy gear at the Shipyard, commission research, and take contracts from the seven clans. Each clan builds its own class of ship, and you can berth more than one.
- **Lead a crew** of five humans, each with a portrait. They gain levels, perks and talents. They have moods and loyalties, they get hurt, and they get older and retire.
- **Visit the clans' outposts** out in the Verge for fuel, repairs, harder jobs and passenger runs. Your standing with each clan opens doors, or closes them.
- **Deal with raiders.** You can pay, talk, run or fight a turn-based battle, take prizes, and hire the captives. Or turn pirate yourself: hunt merchant ships, sell to a den's fence, and live with the law on your heels.
- **Make first contact.** Somewhere far out is an alien outpost. Learn their language one phrase at a time, and find out what they lost.
- **Follow the stories** of the Covenant, who don't trust what they see, and of an old pirate's hidden reserve. They lead to **four endings**, each with its own voiced film, and finished careers go into a hall of fame.

![The four ending cards](docs/screenshots/endings.png)

**Pick your challenge.** Five ranks run from Ensign, a gentle Verge, to Admiral, as brutal as it gets. Or set each rule yourself: ore, life, hostile creatures, pirates, crew pace and reliability, clan trust, and how many outposts and stars there are.

**Hear it.** There's a soundtrack scored by screen and by world, sound effects from the rover's bay door to creature calls, and a voiced opening film. The Archive, the technical record that came with Earth's last transmission, explains each new system the first time it comes up. You can turn it off on the new-game screen or in the Journal.

## Running it locally

The [hosted build](https://iron0037.github.io/after-waking/) is the quickest way to play; it's rebuilt from `main` on every push. To run it yourself, you need [Node.js](https://nodejs.org/) 20 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5173. On Windows you can double-click `play.bat` instead. It installs what's needed, starts the game, and opens your browser.

Games save automatically in the browser's local storage.

## For developers

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm test` | Unit tests, plus a headless bot that plays full careers |
| `npm run typecheck` | Strict TypeScript check |
| `npm run build` | Production build into `dist/` |

The stack is TypeScript, [Preact](https://preactjs.com/), [Vite](https://vitejs.dev/) and [Vitest](https://vitest.dev/). Maps are drawn on 2D canvas.

- `src/sim/`: the game rules. These are pure, deterministic TypeScript with no DOM. The universe is regenerated from a seed and never saved; the save file is plain JSON.
- `src/data/`: content such as commodities, gear, perks, research and Archive entries.
- `src/ui/`: Preact components and screens.
- `tests/`: Vitest suites. `tests/bot.test.ts` plays whole trips headless. `BALANCE=1 npx vitest run tests/career.test.ts` prints a 60-trip career report.
- `tools/art/` and `tools/audio/`: the scripts that generated the game's art, music, sound effects and voices (see below).
- `tools/shots/`: regenerates these README screenshots. Start the dev server, then run `node tools/shots/capture.mjs`; it drives headless Edge or Chrome through real saves.
- `docs/`: design documents. **They contain spoilers for the story.**

`CLAUDE.md` is the project's working guide for the AI coding assistant used to build it. It also doubles as a short architecture overview.

## Art

All the pixel art was generated locally and curated by hand.

- **Ships, outposts, terrain, crew portraits and the compendium:** Stable Diffusion XL, with the Juggernaut XL checkpoint and the Pixel Art XL LoRA.
- **The film panels, the ending cards, the Intrepid and the Remnant:** MOSS-Image.

The scripts in `tools/art/` snap everything to the pixel grid and pack it. The process is described in `docs/art_pipeline.md`.

## Credits

Created by iron0037. Built with the help of Claude (Anthropic).

The pirate's den music was generated with [MusicGPT](https://musicgpt.com), used under its terms for non-commercial use. The rest of the soundtrack and the sound effects were generated locally with Stable Audio Open; the voices are Kokoro text-to-speech.

*Starflight* is a trademark of its respective owners. This is an independent fan-inspired project, not affiliated with or endorsed by them.

## License

No license has been chosen yet, so all rights are reserved for now. You're welcome to read the code and play the game.
