"""
The shipyard icon for the amphibious conversion (AW-376): the map's afloat rover (public/assets/rover-afloat-top.png,
from tools/art/rover_afloat.py) on a patch of water, drawn as one of the equipment candidates so build_atlas.py cuts
it out like the rest. Writes tools/art/output/equipment/boat__1.png; picks.json selects it as "boat": 1.

    python tools/art/equipment/amphibious_icon.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
SPRITE = ROOT / "public/assets/rover-afloat-top.png"
OUT = ROOT / "tools/art/output/equipment/boat__1.png"
SIZE = 512
BG = (206, 206, 206, 255)  # the plain light gray the generated candidates sit on, which the cutout removes


def main() -> None:
    img = Image.new("RGBA", (SIZE, SIZE), BG)
    d = ImageDraw.Draw(img)
    c = SIZE // 2
    # A patch of water with a darker rim and two pale ripple rings.
    d.ellipse([c - 210, c - 150, c + 210, c + 170], fill=(40, 92, 150, 255), outline=(22, 54, 92, 255), width=8)
    d.ellipse([c - 175, c - 120, c + 175, c + 140], outline=(120, 180, 225, 255), width=5)
    d.ellipse([c - 130, c - 85, c + 130, c + 105], outline=(90, 150, 205, 255), width=4)
    # The afloat rover, scaled up in whole pixels and turned a little, as if under way.
    sprite = Image.open(SPRITE).convert("RGBA")
    k = 4
    big = sprite.resize((sprite.width * k, sprite.height * k), Image.NEAREST).rotate(-28, resample=Image.NEAREST, expand=True)
    # Its wake: two pale lines behind the stern.
    d.line([(c - 40, c + 70), (c - 150, c + 160)], fill=(225, 240, 250, 255), width=7)
    d.line([(c + 25, c + 95), (c - 60, c + 185)], fill=(225, 240, 250, 255), width=7)
    img.alpha_composite(big, (c - big.width // 2, c - big.height // 2 - 10))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    img.save(OUT)
    print(OUT.relative_to(ROOT))


if __name__ == "__main__":
    main()
