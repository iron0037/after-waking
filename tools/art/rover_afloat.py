"""
The amphibious rover afloat (AW-376): public/assets/rover-afloat-top.png, built from the rover's own top-down sprite
(public/assets/rover-top.png) so it is plainly the same machine. The wheels are pulled up into wells, and the body
rides in a sealed pontoon hull with a pointed bow; the map draws the wake.

    python tools/art/rover_afloat.py [--preview out.png]

Pure Pillow, deterministic: rerun it after the rover sprite changes.
"""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "public/assets/rover-top.png"
OUT = ROOT / "public/assets/rover-afloat-top.png"

# The rover body's columns and rows in rover-top.png (the wheels sit outside them; the rear pair below BODY_Y1).
BODY_X0, BODY_X1 = 12, 47
BODY_Y1 = 56
# Hull colors: weathered gray plating, a dark waterline, an orange stripe to match the rover.
HULL = (132, 138, 140, 255)
HULL_LIGHT = (168, 172, 170, 255)
HULL_DARK = (78, 84, 88, 255)
OUTLINE = (24, 30, 36, 255)
STRIPE = (196, 104, 52, 255)
WELL = (46, 50, 54, 255)
TYRE = (64, 66, 68, 255)


def is_shadow(p: tuple[int, int, int, int]) -> bool:
    """The flat gray drop shadow under the rover (low saturation, light), which the hull replaces."""
    r, g, b, a = p
    return a > 0 and max(r, g, b) - min(r, g, b) < 14 and r > 120


def build() -> Image.Image:
    rover = Image.open(SRC).convert("RGBA")
    rw, rh = rover.size
    body = rover.crop((BODY_X0, 0, BODY_X1 + 1, BODY_Y1 + 1))
    rh = body.height
    px = body.load()
    for y in range(body.height):
        for x in range(body.width):
            if is_shadow(px[x, y]):
                px[x, y] = (0, 0, 0, 0)

    bw = body.width
    pad = 7  # hull beyond the body on each side
    bow = 16  # pointed bow above the body
    stern = 8
    W = bw + 2 * pad
    H = rh + bow + stern
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx = W / 2
    top = 1
    hull = [
        (cx, top),
        (W - 2, top + bow + 4),
        (W - 1, H - stern - 6),
        (W - 4, H - 2),
        (3, H - 2),
        (0, H - stern - 6),
        (1, top + bow + 4),
    ]
    d.polygon(hull, fill=OUTLINE)
    inner = [(cx, top + 2), (W - 4, top + bow + 5), (W - 3, H - stern - 6), (W - 6, H - 4), (5, H - 4), (2, H - stern - 6), (3, top + bow + 5)]
    d.polygon(inner, fill=HULL)
    # Lit port side, shaded starboard, so the hull reads as rounded.
    for y in range(H):
        for x in range(W):
            if img.getpixel((x, y)) != HULL:
                continue
            if x < cx - bw / 2 - 2:
                img.putpixel((x, y), HULL_LIGHT)
            elif x > cx + bw / 2 + 1:
                img.putpixel((x, y), HULL_DARK)
    # The orange stripe down each side, and the wheel wells with the tyres pulled up into them (three a side).
    for side in (-1, 1):
        sx = int(cx + side * (bw / 2 + pad / 2)) - 1
        d.line([(sx, top + bow + 8), (sx, H - stern - 8)], fill=STRIPE, width=1)
        for k in range(3):
            wy = top + bow + 10 + k * ((rh - 14) // 3)
            wx = int(cx + side * (bw / 2 + 2)) - (4 if side < 0 else 0)
            d.rectangle([wx, wy, wx + 4, wy + 9], fill=WELL)
            d.rectangle([wx + 1, wy + 2, wx + 3, wy + 7], fill=TYRE)
    # The bow's spray rail.
    d.line([(cx, top + 3), (cx, top + bow - 2)], fill=HULL_DARK, width=1)
    # The rover's body rides in the middle.
    img.alpha_composite(body, (pad, bow))
    return img


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--preview", help="Also write an enlarged preview beside the rover sprite, on water")
    args = ap.parse_args()
    img = build()
    img.save(OUT)
    print(OUT.relative_to(ROOT), img.size)
    if args.preview:
        rover = Image.open(SRC).convert("RGBA")
        k = 6
        sheet = Image.new("RGBA", ((rover.width + img.width) * k + 30, max(rover.height, img.height) * k + 20), (38, 78, 130, 255))
        sheet.alpha_composite(rover.resize((rover.width * k, rover.height * k), Image.NEAREST), (10, 10))
        sheet.alpha_composite(img.resize((img.width * k, img.height * k), Image.NEAREST), (rover.width * k + 20, 10))
        sheet.save(args.preview)


if __name__ == "__main__":
    main()
