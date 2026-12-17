# Art Pipeline — Draft 1

## Stable Diffusion WebUI (A1111 v1.10, installed locally)

**Hardware:** an RTX 5060 Ti with 16 GB VRAM, and 16 GB system RAM (since December 2026; everything before was made on an 8 GB card). RTX 50-series cards need PyTorch 2.7 or newer. SDXL fits whole, so `--medvram-sdxl` is off: it only slows things down.

**Where the tools live:** `tools/local_paths.py` finds MOSS, Kokoro, Stable Audio, ComfyUI and Blender from `tools/paths.local.json`. The Stable Diffusion scripts talk to whichever WebUI is running on port 7860. Every request names the checkpoint (`CHECKPOINT` in `tools/art/generate.py`, Juggernaut XL Lightning), so the one selected in the WebUI doesn't matter: the first request switches it, and it stays loaded.

**Pixel Art XL is a LoRA, not a checkpoint.** `pixel-art-xl-v1.1.safetensors` is 170 MB. It modifies an SDXL base model and doesn't work on its own. Required setup:

| Setting | Value |
|---|---|
| Launch args (`webui-user.bat`) | `--api --no-half-vae --opt-sdp-attention` |
| LoRA file location | `models\Lora\pixel-art-xl-v1.1.safetensors` |
| Checkpoint | An SDXL model. `juggernautXL_v9Rdphoto2Lightning` is already installed. `sd_xl_base_1.0` is what the LoRA was trained on. |
| SD VAE | `Automatic`. The current `vae-ft-mse-840000` is an SD 1.5 VAE and breaks SDXL output. |
| Clip skip | 1 |

### Generation settings

| | Juggernaut XL Lightning | SDXL base 1.0 (+ optional LCM LoRA) |
|---|---|---|
| Sampler / schedule | DPM++ SDE / Karras | DPM++ 2M / Karras (or LCM sampler with the LCM LoRA) |
| Steps | 8 (the manifest default since AW-363; 6 speckles at 768 px) | 25–30 (8 with LCM) |
| CFG | 1.5–2 | 5–7 (1.5 with LCM) |
| LoRA tag | `<lora:pixel-art-xl-v1.1:1.0>` (0.8–1.2) | same |
| Size | 1024×1024, or SDXL aspect buckets such as 1216×832 | same |

**Prompt pattern:** `pixel art, <subject>, <setting>, <palette/mood>, <lora:pixel-art-xl-v1.1:1>`

> **Tested on 2026-10-20 (seed 1556087656, Juggernaut Lightning, 6 steps):**
> - **The words "pixel art" must be in the prompt.** Without them, the LoRA barely shows and the photo model's painterly style wins.
> - With the trigger, a bare subject gives a clean sprite on a flat gray background, ideal for background removal.
> - Adding a scene ("in the vastness of space") pulls in a starfield, and the subject gets less coherent. **Generate sprites and backgrounds separately.**
> - LoRA 1.2 + CFG 2 strengthens the pixel look but warps shapes on this model. Stay at 1.0 and CFG 1.5–2.
**Negative:** `3d render, photo, realistic, blurry, smooth shading, text, watermark, signature`

### Post-processing (scripted)
1. **Nearest-neighbor downscale by 8×** (1024 → 128 px) to get true pixel-grid output. Use 4× for larger portraits.
2. **Palette quantization** to a shared project palette (e.g. 32–48 colors), so all assets match.
3. **Background removal** for sprites (e.g. `rembg`), then trim.
4. Integer-scale upward in-engine. Never use smooth filtering.

### Variants of an existing asset (img2img)
A manifest entry with `"init"` (a file under `tools/art/output/`) and `"denoise"` repaints that image through `/sdapi/v1/img2img` instead of starting from noise, so the result keeps the original's design.

Image-to-image keeps the outline, so it won't add parts outside it. For the landed ships (AW-252), `tools/art/landing_legs.py` first sketches four splayed legs with foot pads behind each hull's raw image. The `hull-<id>-landed` entries then repaint that sketch at denoise 0.4. `tools/art/outline_hulls.py` turns the promoted `hull-<id>-landed.png` into the surface map's `hull-<id>-surface.png`.

### Consistency rules
- One checkpoint and one LoRA weight for the whole project.
- A fixed style suffix appended to every prompt.
- Recorded seeds, so each asset can be regenerated **on the same setup**. A seed doesn't survive a new GPU or PyTorch: the art made before December 2026 (RTX 3060 Ti, PyTorch 2.0) renders as a different design today even at the same settings (AW-363). Keep the chosen raw images; they are the record.
- Every asset is defined in a manifest (`assets/manifest.yaml`: id, prompt, seed, size, post-process steps). A script calls the WebUI API (`/sdapi/v1/txt2img`) and writes the outputs.

## MOSS-Image (`<MOSS_HOME>`)
- A 5B DiT text-to-image model with a Qwen text encoder; Apache-2.0 weights. It's strong at layout and in-image text, which makes it a candidate for title screens, UI mockups and concept art.
- The full bf16 weights are about 27 GB, beyond this GPU. It runs through `run_lowvram.py` with NF4 quantization. Both the browser app (`start_moss.bat`) and `tools/art/moss.py` keep the whole model on the GPU (peak 15.9 GB of the 16). `moss.py --offload` keeps it in system memory between steps instead, for a smaller card: same images, about 10% slower (159 s against 142 s per 1344×768 image, 40 steps).
- Launch on port 7870, so it doesn't collide with the SD WebUI on 7860. Don't run both at the same time: MOSS can use up to 15 GB of the 16 GB of VRAM.
- `tools/art/moss.py` takes several asset ids per run, so the model (about 80 s to load) loads once. Each 1344×768 image took about 3 minutes on the old card, and takes about 2.4 on the new one.
- Close the SD WebUI first.
- **Turbo, for drafts (AW-362):** in ComfyUI, the community 8-step add-on (lodestones/MOSS-Image-SFT-8-steps-dmd, a LoRA) renders a 1344×768 panel in about 12 s, against about 97 s for normal MOSS in ComfyUI and 142 s in `moss.py`. Tested on intro-2, ret-5, inf-1 and sd-5: the composition holds up, but it comes out darker and flatter, crowds lose detail, and at CFG 1 the negative prompt does nothing, so stray lettering can appear. Use it to try prompts and seeds, then render the keeper with `moss.py`. Its seeds don't carry over to `moss.py`. The workflow is "MOSS turbo (8 steps)" in ComfyUI. Its model files are in `<MOSS_HOME>/models` (`diffusion_models/moss_image_sft_bf16.safetensors` is the local transformer joined into one file by `merge_shards.py` there).

## ComfyUI (`<COMFYUI_HOME>`)
Comfy Desktop, with its build, models and output in `ComfyUI-Installs`, `ComfyUI-Shared` and `ComfyUI-Cache` beside the app. It also reads the WebUI's checkpoints, LoRAs and VAEs, through an `extra_model_paths.yaml` in the build's ComfyUI folder, and the MOSS models folder. Workflows are run by hand in its UI; no script drives it yet. The saved workflows (Workflows panel):

| Workflow | Model | Speed (1344×768 unless noted) | Use it for |
|---|---|---|---|
| Juggernaut XL quick | Juggernaut XL Lightning, optional pixel-art LoRA | 5–7 s at 1024² | Quick SDXL images and sprite ideas (the game's sprites still come from the scripts above) |
| MOSS turbo (8 steps) | MOSS-Image SFT + 8-step LoRA (AW-362) | about 12 s | Drafting film-panel prompts and seeds; render the keeper with `moss.py` |
| Krea 2 Turbo - text to image | Krea 2 Turbo, fp8 (AW-368) | 18–30 s | Photographic images that follow long prompts closely: promotion, store-page art, concept references |
| Krea 2 Turbo - style reference | Krea 2 Turbo + ostris's style-reference LoRA | about 40 s | New subjects in the look of a reference image |

- **Style reference is the suggested use for game art:** load a finished panel or sprite as the reference and describe a new subject; it takes on the reference's palette and rendering. Tested with intro-3 (the cryodeck) as the reference and a rover on an ice shore as the subject: both seeds took its teal-and-slate palette, and one came out fully pixel-art, so try several seeds. Pixel-process the result like any other raw image.
- **Krea 2 has no negative prompt** at its settings (CFG 1): describe what you want instead. It takes about 14 GB of VRAM, so close the WebUI and MOSS first.
- **License:** the Krea 2 Community License. Sources disagree on its commercial limits (a seat cap or a revenue cap), so read the license itself before anything made with Krea 2 ships or is published. Like Stable Audio's, note it in the README credits if it does.
- Comfy-Org repackages each model for ComfyUI (Comfy-Org/MOSS-Image, Comfy-Org/Krea-2), and ComfyUI ships matching template workflows. Hugging Face downloads here often reset mid-file: resume with `curl -C -` and check the SHA-256 against the file's `x-linked-etag`.

## Blender (`<BLENDER_HOME>`)
- `tools/art/planets.py` renders a lit, rotating globe per world type, then pixel-processes 24-frame spins and a contact sheet (AW-359). Candidates only: the system view keeps its procedural planets, which are unique per body. The globes are for hero art or fixed story worlds if a spot comes up.
- The system view's atmosphere glow (AW-364) came out of that work. Rings on giants are an open idea; see AW-359 for how they'd fit the moon orbits.

## Intro scenes (AW-234)
- Seven panels, `intro-1` … `intro-7` in `tools/art/manifest.json`, rendered with MOSS at 1344×768 and pixel-snapped ×4 to 336×192. They're shown full-screen with `image-rendering: pixelated` and panned or zoomed by CSS.
- Script, captions, spoken forms and motion are in `src/data/intro.json`.

## The Return ending's cinematic (AW-277)
- Nine panels, `ret-1` … `ret-8c` in `tools/art/manifest.json`, rendered with MOSS at 1344×768 like the intro (seed 1, except ret-2 at seed 3: seed 1 put garbled lettering on a banner). They live in `public/assets/ending-return/`.
- Script, speakers, voices, chords and motion are in `src/data/ending-return.json`. Scenes marked `"when": "covenant"` replace the plain coda for a captain with 3+ Covenant clues.
- Voices: `<KOKORO_HOME>/.venv/Scripts/python tools/audio/narrate.py --script src/data/ending-return.json --out public/assets/ending-return`. The narrator is bf_emma; the council is bm_george, launch control am_michael, navigation af_sarah, and the eldest listener bf_isabella.

## The Awaken ending's cinematic (AW-277)
- Ten scenes on nine panels, `awk-1` … `awk-10` in `tools/art/manifest.json` (awk-6, the status panel, plays twice), rendered with MOSS at 1344×768, seed 1. They live in `public/assets/ending-awaken/`.
- The scenes: the edge of the Verge, the cockpit, the eldest listener on the radio, the ship dissolving, the frosted pod lid, the status panel, the cryodeck, the true stars, "Session ended. Resume?", and the captain at the next pod.
- Script and voices: `src/data/ending-awaken.json`, rendered with `narrate.py --script src/data/ending-awaken.json --out public/assets/ending-awaken`. The narrator is bf_emma, navigation af_sarah, and the eldest listener bf_isabella. The panel's text is spoken plainly ("Intrepid. Cryostasis...") and shown in full in the caption, since MOSS can't letter.
- Both endings open with their cinematic and can be watched again from the ending card.
- The player is `src/ui/Cinematic.tsx`, shared with the intro.

## Voice: Kokoro (`<KOKORO_HOME>`)
- Kokoro-82M, a small open (Apache-2.0) text-to-speech model, run through `kokoro-onnx` on the CPU. The venv is `<KOKORO_HOME>\.venv`, and the models are in `<KOKORO_HOME>\models` (`kokoro-v1.0.onnx`, `voices-v1.0.bin`), outside the repo.
- `<KOKORO_HOME>/.venv/Scripts/python tools/audio/narrate.py` renders every intro line to `public/assets/intro/vo-<n>.ogg` (Ogg Vorbis, padded, normalised to −1 dBFS). `--only N` re-renders one line.
- `--sample VOICE ...` renders one line in several voices to `tools/audio/samples/` (not committed), for choosing a narrator. The voice and speed are set in `src/data/intro.json`.
- When a line has numbers, a `say` field gives the spoken form ("twenty seventy-one"), and the caption keeps the digits.

## Shipyard equipment sprites (AW-332)
One 64 px sprite per upgrade. Prompts are in `tools/art/equipment/manifest.json`, the chosen seeds in `picks.json`. With the WebUI running, `python tools/art/equipment/generate.py` renders candidates and contact sheets; `build_atlas.py` cuts out the picks and writes `public/assets/equipment/atlas.webp` and `src/data/equipment-sprites.json`. A new upgrade needs an entry in both files (tests/art-assets.test.ts checks).

Two pieces of rover art are built, not generated (AW-376): `tools/art/rover_afloat.py` makes the map's afloat rover (`public/assets/rover-afloat-top.png`) from `rover-top.png`, and `tools/art/equipment/amphibious_icon.py` puts that sprite on a patch of water as the amphibious conversion's candidate (`boat__1.png`, picked as seed 1). Rerun both, then `build_atlas.py`, if the rover sprite changes.

Start the WebUI with `HF_HUB_OFFLINE=1` (set in its webui-user.bat): without it, a missing tokenizer file makes it download 12 GB of CLIP weights it does not need. Do not poll its API while it starts (wait for "Model loaded" in its log), or it crashes.

## World colors (AW-333)
Terrain textures are drawn once and recolored per world, so new terrain art should stay close to neutral in hue; its color comes from the palette.
- `src/sim/worldlook.ts` decides each world's tones: rock from the ore it holds unusually much of for its kind (not always the top resource signature), plants from its star (G green; K gold, rust or red; M violet or near-black; F and A teal). Lifeless continental and ocean worlds get bare dust and rubble in place of plants.
- `src/ui/worldPalette.ts` turns the tones into colors. It recolors the kind palettes in `palette.ts` in OKLab, keeping each color's lightness, so marker contrast carries over.
- `tests/world-colors.test.ts` checks every tone combination against the map markers and checks that terrain types stay distinct from each other. Run it after changing either palette.
- The Blender globes (`tools/art/planets.py`, AW-359) are rendered once per world type. Before they go into the game, they need tinting per palette, or one render per tone family.
