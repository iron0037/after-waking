"""Planet globes rendered in Blender, then pixel-processed (AW-359). Candidates only: nothing here is wired into the game.

    python tools/art/planets.py                      # every world type
    python tools/art/planets.py --only ocean gasGiant --frames 8 --samples 32
    python tools/art/planets.py --process-only       # redo the pixel pass on existing renders

Blender comes from tools/local_paths.py ("blender"). The colors are read from src/ui/palette.ts, so the globes
match the game's own palette. Writes, under tools/art/output/planets/:
  render/<kind>/frame_NN.png   Blender's renders (transparent background)
  <kind>/frame_NN.png          pixel-processed frames
  <kind>/strip.png             the frames side by side (a sprite strip)
  <kind>/spin.gif              an animated preview
  sheet.png                    every kind: the full render, the pixel version and a row of frames
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from local_paths import tool_home  # noqa: E402

ART = Path(__file__).resolve().parent
ROOT = ART.parents[1]
OUT = ART / "output" / "planets"
KINDS = ["asteroid", "barren", "desert", "terrestrial", "ocean", "ice", "hothouse", "volcanic", "gasGiant", "iceGiant"]
TERRAIN_KEYS = ["plain", "rough", "mountain", "ice", "liquid", "lava"]


def palette() -> dict:
    """BODY_COLOR and TERRAIN_COLORS from src/ui/palette.ts."""
    src = (ROOT / "src" / "ui" / "palette.ts").read_text(encoding="utf-8")
    body = dict(re.findall(r'^\s+(\w+): "(#[0-9a-fA-F]{3,6})",', src.split("BODY_COLOR")[1].split("};")[0], re.M))
    terrain = {k: re.findall(r'"(#[0-9a-fA-F]{3,6})"', v) for k, v in re.findall(r"^\s+(\w+): \[([^\]]+)\]", src.split("TERRAIN_COLORS")[1].split("};")[0], re.M)}
    return {k: {"base": body[k], **dict(zip(TERRAIN_KEYS, terrain[k]))} for k in KINDS}


def render(kinds: list[str], size: int, frames: int, samples: int) -> None:
    job = {"out": str(OUT / "render"), "size": size, "frames": frames, "samples": samples, "only": kinds, "kinds": palette()}
    jobfile = OUT / "job.json"
    OUT.mkdir(parents=True, exist_ok=True)
    jobfile.write_text(json.dumps(job, indent=1), encoding="utf-8")
    blender = tool_home("blender") / "blender.exe"
    t = time.perf_counter()
    proc = subprocess.run([str(blender), "-b", "--factory-startup", "--python", str(ART / "planets_blender.py"), "--", str(jobfile)],
                          capture_output=True, text=True, encoding="utf-8", errors="replace")
    for line in proc.stdout.splitlines():
        if line.startswith("PLANET") or "Error" in line or "Traceback" in line:
            print(line, flush=True)
    if proc.returncode != 0:
        print(proc.stdout[-3000:], proc.stderr[-3000:], file=sys.stderr)
        raise SystemExit(f"Blender exited with {proc.returncode}")
    print(f"rendered {', '.join(kinds)} in {time.perf_counter() - t:.0f} s", flush=True)


def pixelate_frames(kind: str, factor: int, colors: int) -> list[Image.Image]:
    """Downscale every frame by `factor` (alpha too), then quantize them all to one shared palette so the spin doesn't flicker."""
    files = sorted((OUT / "render" / kind).glob("frame_*.png"))
    small = []
    for f in files:
        im = Image.open(f).convert("RGBA")
        small.append(im.resize((im.width // factor, im.height // factor), Image.BOX))
    # One palette for the whole spin, from a strip of every frame's opaque pixels.
    strip = Image.new("RGB", (small[0].width * len(small), small[0].height))
    for i, im in enumerate(small):
        strip.paste(im.convert("RGB"), (i * im.width, 0), im)
    pal = strip.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    out = []
    for im in small:
        q = im.convert("RGB").quantize(palette=pal, dither=Image.Dither.NONE).convert("RGBA")
        alpha = im.getchannel("A").point(lambda a: 255 if a >= 110 else 0)
        q.putalpha(alpha)
        out.append(q)
    return out


def process(kinds: list[str], factor: int, colors: int) -> None:
    for kind in kinds:
        frames = pixelate_frames(kind, factor, colors)
        folder = OUT / kind
        folder.mkdir(parents=True, exist_ok=True)
        for i, im in enumerate(frames):
            im.save(folder / f"frame_{i:02d}.png")
        w, h = frames[0].size
        strip = Image.new("RGBA", (w * len(frames), h))
        for i, im in enumerate(frames):
            strip.paste(im, (i * w, 0))
        strip.save(folder / "strip.png")
        # The preview GIF is shown 3x on space black, as it would sit in the game.
        big = []
        for im in frames:
            bg = Image.new("RGBA", (w, h), (5, 7, 15, 255))
            bg.alpha_composite(im)
            big.append(bg.convert("RGB").resize((w * 3, h * 3), Image.NEAREST))
        big[0].save(folder / "spin.gif", save_all=True, append_images=big[1:], duration=110, loop=0)
        print(f"{kind}: {len(frames)} frames at {w}x{h}, {colors} colors -> {folder}", flush=True)


def sheet(kinds: list[str]) -> None:
    rows = []
    for kind in kinds:
        render0 = OUT / "render" / kind / "frame_00.png"
        if render0.exists():
            rows.append((kind, Image.open(render0).convert("RGBA"), sorted((OUT / kind).glob("frame_*.png"))))
    T, P = 300, 300
    nf = 8
    img = Image.new("RGB", (160 + T + 10 + P + 10 + nf * 74, len(rows) * (T + 10) + 30), (5, 7, 15))
    d = ImageDraw.Draw(img)
    d.text((6, 8), "Blender render | pixel version, shown at 2.3x | every 3rd frame of the spin", fill=(255, 220, 120))
    for r, (kind, full, frames) in enumerate(rows):
        y = 30 + r * (T + 10)
        d.text((6, y + 6), kind, fill=(215, 227, 244))
        img.paste(full.resize((T, T), Image.LANCZOS), (160, y), full.resize((T, T), Image.LANCZOS))
        px = Image.open(frames[0]).convert("RGBA")
        bigpx = px.resize((P, P), Image.NEAREST)
        img.paste(bigpx, (160 + T + 10, y), bigpx)
        step = max(1, len(frames) // nf)
        for j, f in enumerate(frames[::step][:nf]):
            im = Image.open(f).convert("RGBA").resize((64, 64), Image.NEAREST)
            img.paste(im, (160 + T + 10 + P + 10 + j * 74, y + T // 2 - 32), im)
    img.save(OUT / "sheet.png")
    print(OUT / "sheet.png", img.size)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", nargs="+", choices=KINDS)
    ap.add_argument("--size", type=int, default=512, help="Blender render size (px)")
    ap.add_argument("--frames", type=int, default=24, help="frames per full turn")
    ap.add_argument("--samples", type=int, default=48)
    ap.add_argument("--factor", type=int, default=4, help="pixel size: 512 / 4 = 128 px sprites")
    ap.add_argument("--colors", type=int, default=32)
    ap.add_argument("--process-only", action="store_true")
    args = ap.parse_args()
    kinds = args.only or KINDS
    if not args.process_only:
        render(kinds, args.size, args.frames, args.samples)
    process(kinds, args.factor, args.colors)
    sheet(KINDS)
    return 0


if __name__ == "__main__":
    sys.exit(main())
