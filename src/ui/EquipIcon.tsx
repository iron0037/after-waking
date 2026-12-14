/**
 * Shipyard equipment sprites (AW-332): one 64 px pixel-art cell per upgrade, packed in public/assets/equipment/atlas.webp.
 * Built by tools/art/equipment/build_atlas.py, which also writes the index of cells.
 */
import sheet from "../data/equipment-sprites.json";

const CELLS = sheet.sprites as unknown as Record<string, [number, number]>;

/** An upgrade's picture, or nothing for one without a sprite. */
export function EquipIcon({ id }: { id: string }) {
  const cell = CELLS[id];
  if (!cell) return null;
  return (
    <span
      class="equip-icon"
      aria-hidden="true"
      style={{
        backgroundImage: "url(./assets/equipment/atlas.webp)",
        backgroundSize: `${sheet.width}px ${sheet.height}px`,
        backgroundPosition: `${-cell[0] * sheet.cell}px ${-cell[1] * sheet.cell}px`,
      }}
    />
  );
}
