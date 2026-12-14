# Audio: sound effects (AW-31)

This covers the game's sound effects and ambience, and the soundtrack (AW-274) at the end.

## Decisions [DECIDED]

- **Style:** retro and synthesized, close to the intro's music. Soft by default; nothing plays every frame.
- **Voice call-outs** are recorded alerts in the intro narrator's voice (Kokoro, offline): a recording, not a crewmate.
- **Three sources, each where it fits best:**
  1. **Synthesized in the browser** (Web Audio, `src/ui/audio/synth.ts`): clicks, beeps, scanner sweeps,
     pings, alarms, zaps, and anything abstract. No files, easy to tweak, no licensing.
  2. **Free CC0 libraries** for physical one-offs (clunks, impacts, hisses, splashes): Kenney's Sci-Fi,
     Interface and Impact packs; the Sonniss game-sound bundles; Freesound filtered to CC0. Every file's
     license goes in `public/assets/sfx/CREDITS.md`.
  3. **Stable Audio Open, run locally** on an 8 GB GPU (installed outside the repo, like Kokoro and MOSS: see tools/local_paths.py; it can't
     share the GPU with Stable Diffusion) for custom sounds the libraries won't have: the drill loop, rover
     motors, alien creature calls, each world type's surface ambience. Re-check its license (Stability's
     Community License) before shipping.
- **The rules stay silent.** Sounds are triggered in the interface, from things that already happen: an
  action's result and the change it made (`src/ui/audio/triggers.ts`), notices, and the animations that
  start and stop loops.

## Stable Audio Open (setup)

- **Where:** `<STABLE_AUDIO_HOME>`. A Python 3.11 venv (`.venv`: PyTorch cu128, diffusers, transformers, torchsde), and the
  model in diffusers format in `models\stable-audio-open-1.0` (5 GB; the duplicate full checkpoints are skipped).
- **Model access:** the model is gated on Hugging Face. The license was accepted on the user's account, and the CLI is
  logged in with their read token (`<STABLE_AUDIO_HOME>\.venv\Scripts\hf.exe auth login`). `<STABLE_AUDIO_HOME>\download.py`
  re-downloads it, retrying through dropped connections.
- **Making sounds:** prompts live in `tools/audio/sfx.json`; `tools/audio/sfx.py` renders takes to
  `tools/audio/output/<id>/` (not committed). Copy the chosen take into `public/assets/sfx/`. About 22 s per 3-second
  clip on an 8 GB GPU after a 25 s model load. It shares the GPU, so don't run it alongside MOSS or the SD WebUI.
- **License:** Stability AI Community License. Re-check its terms before shipping anything it made.

## The engine

`src/ui/audio/engine.ts`: one AudioContext, created on the first click or key (browsers require it), with
a bus per kind of sound under a master gain: **interface**, **effects**, **ambience**, **music**. Volumes and
a mute are set in Options and the top bar's Sound menu, and remembered in the browser. The intro's music
and narration follow them too.

## What needs sound

| Area | Sounds |
|---|---|
| Everywhere | button click, blocked thunk, notice chime, credits in, purchase, level-up, discovery ping |
| Travel | fold (spool-up and boom), drive ready, burn rumble (loop), entering orbit, docking, undocking |
| System view | scan sweep, survey hum, probe launch, probe static and events, probe recovered or lost, Helm tow |
| Surface | landing, lift-off, hop, rover deploy and stow, rover motor (loop), boat launch, sailing (loop), drill (loop), prospect, sample sealed, recharge, deposit found, unknown reading, storm or quake, rover hit or wrecked, stun prod, net |
| Combat | hail, laser, kinetic battery, shield hit, hull hit, system damage alarm, they strike their colors, victory, losing cargo |
| The Intrepid | market sale, fuel pump, gear fitted, contract signed, contract complete, research started |
| Ambience (loops) | the Intrepid's hum, space drone, surface ambience per world type, Badlands creature calls |

## Phases

1. **Done:** the engine, volume settings, and the synthesized interface and travel sounds: click, blocked,
   notice, credits, purchase, level-up, discovery, fold, land, lift-off, dock, undock, orbit, and the burn loop.
   **Pass 2 (AW-281), done:** every sound gets a shared reverb and stereo; notices and credits no longer
   chime like bells. New: refuel (pouring liquid), orbital scan, survey (stylus on a chart), probe whoosh,
   raider-hail danger sting, rover bay open and close, boat splash, ship hop, recharge (power-up), drilling
   (hammer strikes for as long as the job's time-lapse runs), the rover and boat motors while driving, and
   the voice call-outs "Mineral detected" and "Lifeform detected" (intro narrator, Kokoro bf_emma;
   `tools/audio/callouts.py`), at most one of each per action.
2. **The rest of the surface (AW-285), done, synthesized:** prospecting (core sampler), a sample sealed, the
   stun prod, the net, the rover disabled (crunch and alarm), drill trouble (storm, quake, breakdown), and the
   background beds on the new Ambience slider: each world's weather by kind (thin wind, desert, living world,
   ocean surf, ice, hothouse, volcanic, airless), a lapping exotic sea, and the Intrepid's hum while docked
   (`src/ui/audio/ambience.ts`). The drill sound is hammer strikes only (AW-284).
   **Creature calls (Stable Audio Open), done:** five calls in `public/assets/sfx/creature-*.ogg`, one per kind:
   sea life moans, hunters growl, big grazers bellow, skittish things click, the rest chirp
   (`src/ui/audio/creatures.ts`). Every 7 s or so, a creature within 9 hexes of the rover (or the ship) may call,
   louder when near and panned to its side, on the ambience bus. Takes are mastered to even loudness by
   `tools/audio/master_sfx.py`.
3. **Combat (AW-286), done:** each battle turn plays in order: thrusters when the range changes, our lasers
   and kinetic battery, the far-off explosion when they land, their fire coming in, then a hull impact, a
   shield shimmer or a near miss, and the klaxon when a system is knocked past half or out. Endings: a fanfare
   when they strike their colors, a falling phrase and the hold being stripped when you lose, a drive surge
   when you escape, two warm notes when it's talked down or they break off. The hail keeps its danger sting.

## Music (AW-274)

The soundtrack is a set of looping cues, each a Stable Audio Open render picked by ear from three takes, like the creature calls. The picks are noted in `tools/audio/music.json`. Those are title 3, Intrepid 3 (a lounge prompt; the first prompt sounded like a church fugue), space 2, combat 2, calm 1, wild 3, dire 1 and strange 1. The Infamy ending's score is `music-ending-infamy` 2. Shattered Dreams plays `music-ending-shattered` 1 until the user has picked a take.

**Known behavior: the church fugue.** Stable Audio Open tends to turn some prompts into something like organ or choral counterpoint, whatever the prompt asks for. It has happened twice: the Intrepid's first prompt, and the Infamy ending's sea shanty (`music-ending-infamy-b`: fiddle, accordion and stomping percussion; all three takes). Listing "organ, choir, church" in the negative prompt went along with the Intrepid's retry, but the shanty's only said "choir". What to try:
- Put "organ, choir, church, fugue" in the negative prompt from the start.
- Suspect folk and accordion prompts in particular. The den's theme, also rowdy tavern music, ended up as an outside track (MusicGPT) as well.
- Ask for a film-score or synthesizer style instead, which has been more reliable.
- After a second failed prompt, use an outside track: `master_music.py` takes a file in place of a seed.

| Cue | Plays |
|---|---|
| `music-title` | The title screen, and under the ending card |
| `music-intrepid` | The Intrepid and the clan outposts |
| `music-space` | The star map and system view |
| `music-surface-calm` | Landed on asteroids, barren rock, ice and desert: serene and contemplative |
| `music-surface-wild` | Landed on green and ocean worlds: a sense of adventure |
| `music-surface-dire` | Landed on volcanic and hothouse worlds: foreboding |
| `music-surface-strange` | Landed on a world with a methane, ammonia, nitrogen or acid sea: discordant and odd |
| `music-den` | Inside a pirate's den (AW-297): a raucous shanty. Not a Stable Audio render: made by the user with MusicGPT (musicgpt.com), non-commercial use only, and mastered with `master_music.py music-den:freebooter.mp3` (the source mp3 stays out of the repo). Two rounds of Stable Audio takes were too calm. |
| `music-combat` | While a raider is on the scope (contact, hail, battle) |

- **Choosing the cue:** `musicFor()` in `src/ui/audio/music.ts` picks it from the screen and the encounter, and `App` plays it. `audio.music()` crossfades between cues over 2.5 s, and a cue asked for before the first click starts with it. Cinematics have their own score, so the soundtrack steps aside for them.
- **Prompts:** `tools/audio/music.json`, rendered with `sfx.py --manifest music.json` at 45 s (the model's limit is 47).
- **Mastering:** `tools/audio/master_music.py` turns each pick into a seamless loop by folding its last 4 s over its start, matches the cues' loudness and writes `public/assets/music/<cue>.ogg`. It plays at 0.45 on the music bus, under the effects.
- **Ogg writing:** libsndfile's Vorbis encoder crashes the process when a long clip is written in one call, so both tools write a second at a time.
