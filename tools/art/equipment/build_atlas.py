"""Turn the picked equipment candidates into the Shipyard's sprite atlas (AW-332).

    python tools/art/equipment/build_atlas.py [--preview preview.png]

Reads picks.json (upgrade id -> seed, or {"seed", ...} with "crop" a box in raw pixels, "dark" the
darkest shadow to remove, "tint" how tinted it may be, and "holes" to clear background showing through the middle) and the candidates in
tools/art/output/equipment. For each: take off the flat background and the flat drop shadow beside it, then shrink to a
64x64 cell as the compendium's sprites are. Writes public/assets/equipment/atlas.webp and src/data/equipment-sprites.json.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import math
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent
PUBLIC = ROOT / "public" / "assets" / "equipment"
RAW = HERE.parent / "output" / "equipment"
INDEX = ROOT / "src" / "data" / "equipment-sprites.json"
COLS = 8

_spec = importlib.util.spec_from_file_location("compendium_atlas", HERE.parent / "compendium" / "build_atlas.py")
comp = importlib.util.module_from_spec(_spec)
sys.modules["compendium_atlas"] = comp
_spec.loader.exec_module(comp)


def unshadow(img: Image.Image, dark: float = 0.66, holes: bool = False, tint_max: float = 0.06) -> Image.Image:
    """Paint the drop shadow with the background's color: flat, a darker shade of it, and touching it."""
    arr = np.array(img.convert("RGB")).astype(np.float64)
    h, w = arr.shape[:2]
    bg = np.median(np.concatenate([arr[0], arr[-1], arr[:, 0], arr[:, -1]]), axis=0)
    lum = arr.mean(2) / bg.mean()
    tint = np.abs(arr / np.maximum(arr.mean(2, keepdims=True), 1) - bg / bg.mean()).max(2)
    # Flat: hardly any change across a few pixels either way. The machines' gray plates have outlines and texture.
    gray = arr.mean(2)
    pad = np.pad(gray, 2, mode="edge")
    win = np.lib.stride_tricks.sliding_window_view(pad, (5, 5))
    flat = win.max(axis=(2, 3)) - win.min(axis=(2, 3)) < 14
    near = np.sqrt(((arr - bg) ** 2).sum(2)) < 26
    shade = (lum > dark) & (lum < 1.02) & (tint < tint_max)
    ok = near | (shade & flat)
    seen = np.zeros((h, w), bool)
    q = deque([(0, x) for x in range(w)] + [(h - 1, x) for x in range(w)] + [(y, 0) for y in range(h)] + [(y, w - 1) for y in range(h)])
    if holes:  # background showing through the middle of a ring or between a tripod's legs
        q.extend(zip(*(v.tolist() for v in np.nonzero(near))))
    while q:
        y, x = q.popleft()
        if y < 0 or x < 0 or y >= h or x >= w or seen[y, x] or not (ok[y, x] or _rim(shade, seen, y, x)):
            continue
        seen[y, x] = True
        q.extend([(y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)])
    arr[seen] = bg
    if holes:
        arr[seen] = np.nan
    alpha = np.where(np.isnan(arr[:, :, 0]), 0, 255).astype(np.uint8)
    return Image.fromarray(np.dstack([np.nan_to_num(arr).astype(np.uint8), alpha]), "RGBA")


def keyed_sprite(img: Image.Image) -> Image.Image:
    """The compendium's shrink, for an image whose every background pixel is the magenta key."""
    a = np.array(img)
    solid = ~((a[:, :, 0] == 255) & (a[:, :, 1] == 0) & (a[:, :, 2] == 255))
    rgba = np.dstack([a, np.where(solid, 255, 0).astype(np.uint8)])
    comp.drop_specks(rgba, max(6, a.shape[0] * a.shape[1] // 1500))
    rgba[rgba[:, :, 3] == 0, :3] = a[solid].mean(axis=0).astype(np.uint8)
    im = Image.fromarray(rgba, "RGBA")
    im = im.crop(im.getchannel("A").getbbox())
    k = comp.FIT / max(im.size)
    size = (max(1, round(im.width * k)), max(1, round(im.height * k)))
    alpha = np.array(im.getchannel("A").resize(size, Image.BOX))
    col = im.convert("RGB").resize(size, Image.BOX).quantize(colors=comp.COLORS, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    out = Image.fromarray(np.dstack([np.array(col), np.where(alpha >= 128, 255, 0).astype(np.uint8)]), "RGBA")
    cell = Image.new("RGBA", (comp.CELL, comp.CELL), (0, 0, 0, 0))
    cell.paste(out, ((comp.CELL - size[0]) // 2, (comp.CELL - size[1]) // 2))
    return cell


def _rim(shade: np.ndarray, seen: np.ndarray, y: int, x: int) -> bool:
    """The blurred step from background to shadow isn't flat; let the fill cross it."""
    return bool(shade[y, x])


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--preview", default="")
    args = ap.parse_args()
    picks = json.loads((HERE / "picks.json").read_text(encoding="utf-8"))
    keys = [e["id"] for e in json.loads((HERE / "manifest.json").read_text(encoding="utf-8"))["entries"] if e["id"] in picks]
    cell = comp.CELL
    rows = math.ceil(len(keys) / COLS)
    atlas = Image.new("RGBA", (COLS * cell, rows * cell), (0, 0, 0, 0))
    index: dict[str, list[int]] = {}
    for i, key in enumerate(keys):
        pick = picks[key] if isinstance(picks[key], dict) else {"seed": picks[key]}
        raw = Image.open(RAW / f"{key}__{pick['seed']}.png").convert("RGB")
        if "crop" in pick:
            raw = raw.crop(pick["crop"])
        raw = raw.resize((raw.width // 2, raw.height // 2), Image.BOX)
        clean = unshadow(raw, pick.get("dark", 0.66), pick.get("holes", False), pick.get("tint", 0.06))
        if pick.get("holes"):  # a key color the cutout can find everywhere, not just from the border
            keyed = Image.new("RGB", clean.size, (255, 0, 255))
            keyed.paste(clean.convert("RGB"), mask=clean.getchannel("A"))
            sprite = keyed_sprite(keyed)
        else:
            sprite = comp.sprite(clean.convert("RGB").resize((clean.width * 2, clean.height * 2), Image.NEAREST), 20.0)
        atlas.paste(sprite, ((i % COLS) * cell, (i // COLS) * cell))
        index[key] = [i % COLS, i // COLS]
    PUBLIC.mkdir(parents=True, exist_ok=True)
    atlas.save(PUBLIC / "atlas.webp", lossless=True, quality=100, method=6)
    data = {"cell": cell, "cols": COLS, "width": atlas.width, "height": atlas.height, "sprites": index}
    INDEX.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(keys)} sprites, {atlas.size}, {(PUBLIC / 'atlas.webp').stat().st_size} bytes")
    if args.preview:
        bg = Image.new("RGBA", atlas.size, (18, 24, 40, 255))
        bg.alpha_composite(atlas)
        bg.convert("RGB").resize((atlas.width * 3, atlas.height * 3), Image.NEAREST).save(args.preview)


if __name__ == "__main__":
    main()
