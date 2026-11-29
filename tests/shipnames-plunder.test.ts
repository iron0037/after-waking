/** AW-302 (naming ships) and AW-303 (choosing what to take from a prize). */
import { describe, expect, it } from "vitest";
import { bestPlunder, loadPlunder, newGame, renameShip, sellPrice, shipNameProblem, type Prize } from "../src/sim";

describe("ship names (AW-302)", () => {
  it("renames a ship, keeping names unique and short", () => {
    const s = newGame({ seed: 42 });
    s.berthed = [{ name: "Old Faithful", hull: "scout", upgrades: [], fuel: 0, cargo: {} }];
    expect(renameShip(s, null, "  Morning Star ").ok).toBe(true);
    expect(s.ship.name).toBe("Morning Star");
    expect(renameShip(s, 0, "morning star").ok).toBe(false);
    expect(shipNameProblem(s, "")).toMatch(/needs a name/);
    expect(shipNameProblem(s, "x".repeat(40))).toMatch(/under/);
  });
});

describe("plunder (AW-303)", () => {
  const prize = (loot: Prize["loot"]): Prize => ({ salvage: 0, captainBounty: 0, loot, captives: 3, promising: [] });

  it("takes the most valuable per tonne first when the hold won't take it all", () => {
    const s = newGame({ seed: 42 });
    s.ship.cargo = { ironNickel: 190 }; // 10 t free in the stock 200 t hold
    const p = prize({ copper: 20, methane: 20 });
    const rich = sellPrice(s.market, "methane") > sellPrice(s.market, "copper") ? "methane" : "copper";
    const best = bestPlunder(s, p);
    expect(best[rich]).toBe(10);
    expect(Object.values(best).reduce((a, b) => a + (b ?? 0), 0)).toBeCloseTo(10, 5);
    // The captain's own choice wins.
    const other = rich === "methane" ? "copper" : "methane";
    const loaded = loadPlunder(s, p, { [other]: 4 });
    expect(loaded[other]).toBe(4);
    expect(loaded[rich]).toBeUndefined();
  });
});
