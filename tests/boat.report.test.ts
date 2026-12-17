/**
 * Boat study (AW-373): the same careers played with and without a survey boat. Skipped in the normal run.
 * Run with: BOATS=1 npx vitest run tests/boat.report.test.ts
 * Options: SEEDS=<count, up to 20>, SALTS=<reshuffles per seed, default 1>, TRIPS (default 40).
 *
 * A bot that owns a boat works the seabed after the land in each region it lands in: it hops the ship to a shore if it
 * isn't on one (keeping half its fuel), sweeps the water, then has the crew work the best seabed seams (bot.ts
 * `workSea`). Net worth gained per game year is compared against the boatless baseline, with a reshuffled baseline
 * as the noise floor (see clans.report.test.ts).
 */
import { describe, it } from "vitest";
import { runBot, DEFAULT_UPGRADES, type BotOptions } from "../src/sim/bot";
import { newGame, YEAR } from "../src/sim";

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const ALL_SEEDS = [42, 7, 2026, 11, 99, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377, 610, 987, 1597, 2584];
const SEEDS = ALL_SEEDS.slice(0, Number(env.SEEDS ?? 6));
const TRIPS = Number(env.TRIPS ?? 40);
const SALTS = Number(env.SALTS ?? 1);

const avg = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length));
const pctOf = (x: number, base: number) => `${x >= base ? "+" : ""}${Math.round(((x - base) / Math.max(1, Math.abs(base))) * 100)}%`;

const VARIANTS: { label: string; upgrades: readonly string[]; saltBase: number }[] = [
  { label: "no boat", upgrades: DEFAULT_UPGRADES, saltBase: 0 },
  { label: "no boat (reshuffled)", upgrades: DEFAULT_UPGRADES, saltBase: 1000 },
  { label: "boat first", upgrades: ["boat", ...DEFAULT_UPGRADES], saltBase: 0 },
  { label: "boat first + cells, motors", upgrades: ["boat", "boatCells", "boatMotors", ...DEFAULT_UPGRADES], saltBase: 0 },
  { label: "boat after the basics", upgrades: [...DEFAULT_UPGRADES, "boat", "boatCells"], saltBase: 0 },
];

describe.skipIf(!env.BOATS)("boat report", () => {
  it("compares careers with and without a boat", () => {
    const profiles: Record<string, BotOptions> = {
      competent: { survey: true, crewShare: 0.05 },
      novice: { novice: true },
    };
    for (const [name, opts] of Object.entries(profiles)) {
      const rows: Record<string, number | string>[] = [];
      let base = 0;
      for (const { label, upgrades, saltBase } of VARIANTS) {
        const runs = SEEDS.flatMap((seed) => Array.from({ length: SALTS }, (_, k) => runBot(seed, TRIPS, { ...opts, upgrades, rngSalt: saltBase + k })));
        const start = newGame({ seed: 1 });
        const perYear = runs.map((r) => (r.state.credits - r.state.loan.balance - (start.credits - start.loan.balance)) / Math.max(0.1, (r.state.time - start.time) / YEAR));
        const mean = avg(perYear);
        if (label === "no boat") base = mean;
        const launches = runs.map((r) => r.state.journal.filter((j) => j.text.startsWith("Launched the boat")).length);
        rows.push({
          variant: label,
          "net worth / yr": mean,
          "vs no boat": label === "no boat" ? "" : pctOf(mean, base),
          "tonnes / career": avg(runs.map((r) => r.state.stats.tonnesMined)),
          "boat launches": avg(launches),
          "owned a boat": `${runs.filter((r) => r.state.ship.upgrades.includes("boat")).length}/${runs.length}`,
          "below start": runs.filter((r) => r.state.credits - r.state.loan.balance < start.credits - start.loan.balance).length,
          errors: runs.reduce((n, r) => n + r.errors.length, 0),
        });
      }
      console.log(`\n${name}: ${SEEDS.length} seeds x ${SALTS} salts, ${TRIPS} trips`);
      console.table(rows);
    }
  }, 3_600_000);
});
