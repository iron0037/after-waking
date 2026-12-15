"""Candidates for the Shipyard's equipment sprites (AW-332), via the Stable Diffusion WebUI API, with contact sheets.

Usage (WebUI running with --api on 127.0.0.1:7860):
    python tools/art/equipment/generate.py [-n 4] [--only id,id] [--sheets-only]

Writes tools/art/output/equipment/<id>__<seed>.png and sheet-equipment-<n>.png beside that folder.
Seeds are seedBase + index*100 + variant (+10 for each reworded "take"), so every candidate can be made again from the manifest.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from generate import OUTPUT, require_checkpoint, txt2img  # noqa: E402

OPTS = {"steps": 8, "cfg": 2, "sampler": "DPM++ SDE", "scheduler": "Karras", "width": 1024, "height": 1024}
TILE = 200
PER_SHEET = 12


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("-n", type=int, default=4)
    ap.add_argument("--only", default="")
    ap.add_argument("--sheets-only", action="store_true")
    args = ap.parse_args()
    m = json.loads((HERE / "manifest.json").read_text(encoding="utf-8"))
    out = OUTPUT / "equipment"
    out.mkdir(parents=True, exist_ok=True)
    only = set(filter(None, args.only.split(",")))
    if not args.sheets_only:
        require_checkpoint()
    rows = []
    for i, e in enumerate(m["entries"]):
        seeds = [m["seedBase"] + i * 100 + (e.get("take", 1) - 1) * 10 + v for v in range(args.n)]
        rows.append((e["id"], seeds))
        if args.sheets_only or (only and e["id"] not in only):
            continue
        for seed in seeds:
            path = out / f"{e['id']}__{seed}.png"
            if not path.exists():
                txt2img(m["template"].format(subject=e["subject"]), m["negative"], seed, OPTS).save(path)
                print(path.name, flush=True)
    for s in range(0, len(rows), PER_SHEET):
        sheet(rows[s : s + PER_SHEET], args.n, out, OUTPUT / f"sheet-equipment-{s // PER_SHEET + 1}.png")


def sheet(rows: list[tuple[str, list[int]]], n: int, src: Path, dest: Path) -> None:
    """Two entries across, their candidates side by side; each has a true 64-pixel preview in its corner."""
    img = Image.new("RGB", (2 * n * TILE + 16, (len(rows) + 1) // 2 * (TILE + 18)), (20, 20, 28))
    d = ImageDraw.Draw(img)
    for i, (key, seeds) in enumerate(rows):
        bx, by = (i % 2) * (n * TILE + 16), i // 2 * (TILE + 18)
        d.text((bx + 4, by + 3), key, fill=(255, 220, 120))
        for j, seed in enumerate(seeds):
            path = src / f"{key}__{seed}.png"
            if not path.exists():
                continue
            im = Image.open(path).convert("RGB")
            x = bx + j * TILE
            img.paste(im.resize((TILE, TILE), Image.BOX), (x, by + 18))
            img.paste(im.resize((64, 64), Image.BOX), (x + TILE - 64, by + 18 + TILE - 64))
            d.text((x + 4, by + 20), str(seed), fill=(180, 40, 40))
    img.save(dest)
    print(dest, flush=True)


if __name__ == "__main__":
    main()
