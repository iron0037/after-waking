"""README media (AW-331), from capture.mjs's output: the animated header and the endings strip.

    python tools/shots/make_media.py            # both
    python tools/shots/make_media.py trailer    # tools/shots/frames/trailer/*.png -> docs/screenshots/trailer.webp
    python tools/shots/make_media.py endings    # public/assets/ending-*.png -> docs/screenshots/endings.png

Needs Pillow (any venv that has it, e.g. MOSS's).
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SHOTS = ROOT / "docs" / "screenshots"
FRAMES = ROOT / "tools" / "shots" / "frames"


def trailer(width: int = 800, fps_ms: int = 100) -> None:
    """The intro's panels as an animated WebP: the letterbox bars cropped off, scaled for the README."""
    paths = sorted((FRAMES / "trailer").glob("*.png"))
    if not paths:
        raise SystemExit("no frames: run `node tools/shots/capture.mjs trailer` first")
    frames = []
    for p in paths:
        im = Image.open(p).convert("RGB")
        # The cinematic's picture sits between the 80 px bars at the top and bottom of a 1600×900 frame.
        im = im.crop((0, 80, im.width, im.height - 80))
        frames.append(im.resize((width, round(im.height * width / im.width)), Image.LANCZOS))
    out = SHOTS / "trailer.webp"
    frames[0].save(out, save_all=True, append_images=frames[1:], duration=fps_ms, loop=0, quality=60, method=6)
    print(f"{out.relative_to(ROOT)}: {len(frames)} frames, {out.stat().st_size // 1024} KB")


def endings(scale: int = 2, gap: int = 12) -> None:
    """The four ending cards side by side, scaled up with crisp pixels."""
    cards = [Image.open(ROOT / "public" / "assets" / f"ending-{n}.png").convert("RGB") for n in ("return", "awaken", "infamy", "newhome")]
    w, h = cards[0].width * scale, cards[0].height * scale
    strip = Image.new("RGB", (4 * w + 3 * gap, h), (11, 16, 30))
    for i, c in enumerate(cards):
        strip.paste(c.resize((w, h), Image.NEAREST), (i * (w + gap), 0))
    out = SHOTS / "endings.png"
    strip.save(out, optimize=True)
    print(f"{out.relative_to(ROOT)}: {strip.width}x{strip.height}, {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    wanted = sys.argv[1:] or ["trailer", "endings"]
    for name in wanted:
        {"trailer": trailer, "endings": endings}[name]()
