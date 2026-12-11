/**
 * README screenshots (AW-331): drives headless Edge (or Chrome) over the DevTools protocol, builds each scene from a
 * real save, and writes docs/screenshots/<name>.png at 1600×900. No dependencies beyond Node 22+.
 *
 * Start the dev server first (npm run dev), then:
 *     node tools/shots/capture.mjs              # every shot
 *     node tools/shots/capture.mjs starmap      # just these
 *
 * Shots live in shots.mjs. Each one's `setup` and `steps` run inside the page (they're sent as source, so they can't
 * use anything from this file); `setup` returns a save to load, `steps` clicks through to the view. A shot with
 * `frames` records a short animation into tools/shots/frames/<name>/ for make_gif.py.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SHOTS } from "./shots.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "docs", "screenshots");
const FRAMES = join(ROOT, "tools", "shots", "frames");
const BASE_URL = process.env.SHOTS_URL ?? "http://localhost:5173/";
const PORT = 9333;
const [W, H] = [1600, 900];

const BROWSERS = [
  process.env.SHOTS_BROWSER,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);

/** A shot's method as an expression to send: `async setup() {}` is only valid inside an object literal. */
const fn = (f, key) => `({ ${f.toString()} }).${key}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Helpers every shot's code can use, as `S` (installed after each page load). */
const PRELUDE = `
window.S = {
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  sim: () => import("/src/sim/index.ts"),
  /** Click the first button, tab or radio whose text starts with (or whose label is) the given text. */
  async click(text, { within = document, nth = 0 } = {}) {
    for (let i = 0; i < 60; i++) {
      const els = [...within.querySelectorAll("button, [role=tab], [role=radio], a")].filter(
        (e) => e.textContent.trim().startsWith(text) || (e.getAttribute("aria-label") ?? "").startsWith(text) || (e.title ?? "").startsWith(text),
      );
      if (els[nth]) { els[nth].click(); return; }
      await S.sleep(100);
    }
    throw new Error("nothing to click: " + text);
  },
  /** Press a key (the game listens on window; one event, or a toggle flips twice). */
  key(key) { window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); },
  async until(fn, what = "condition") {
    for (let i = 0; i < 100; i++) { if (fn()) return; await S.sleep(100); }
    throw new Error("timed out waiting for " + what);
  },
};`;

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.waiting = new Map();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.waiting.has(msg.id)) {
        const { ok, fail } = this.waiting.get(msg.id);
        this.waiting.delete(msg.id);
        msg.error ? fail(new Error(msg.error.message)) : ok(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((ok, fail) => this.waiting.set(id, { ok, fail }));
  }
  /** Run code in the page (an expression; awaited), and return its value. */
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  async load(url) {
    await this.send("Page.navigate", { url });
    await sleep(300);
    for (let i = 0; i < 100 && (await this.eval("document.readyState")) !== "complete"; i++) await sleep(100);
    await sleep(800);
    await this.eval(PRELUDE);
  }
  async png(path, format = "png") {
    const r = await this.send("Page.captureScreenshot", { format, ...(format === "jpeg" ? { quality: 92 } : {}) });
    writeFileSync(path, Buffer.from(r.data, "base64"));
  }
}

async function main() {
  const wanted = process.argv.slice(2);
  const shots = wanted.length ? SHOTS.filter((s) => wanted.includes(s.name)) : SHOTS;
  if (shots.length === 0) throw new Error(`no such shot; try: ${SHOTS.map((s) => s.name).join(", ")}`);
  const exe = BROWSERS.find((p) => existsSync(p));
  if (!exe) throw new Error("no Edge or Chrome found; set SHOTS_BROWSER");
  const profile = join(tmpdir(), `aw-shots-${process.pid}`);
  const browser = spawn(exe, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--mute-audio", "--hide-scrollbars", `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
  try {
    let pages = null;
    for (let i = 0; i < 50 && !pages; i++) {
      await sleep(200);
      pages = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).catch(() => null);
    }
    const page = pages?.find((p) => p.type === "page");
    if (!page) throw new Error("the browser didn't open a page");
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((ok, fail) => ws.addEventListener("open", ok) || ws.addEventListener("error", fail));
    const cdp = new Cdp(ws);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    mkdirSync(OUT, { recursive: true });

    // One mid-career save, played by the game's own bot, that most shots start from.
    await cdp.load(BASE_URL);
    console.log("playing a career for the base save...");
    const base = await cdp.eval(`(async () => {
      const bot = await import("/src/sim/bot.ts");
      const sim = await import("/src/sim/index.ts");
      const r = bot.runBot(42, 14, { survey: true, upgrades: bot.DEFAULT_UPGRADES, crewShare: 0.05 });
      return sim.serialize(r.state);
    })()`);

    for (const shot of shots) {
      process.stdout.write(`${shot.name}... `);
      await cdp.load(BASE_URL + (shot.query ?? ""));
      await cdp.eval(`localStorage.clear()`);
      if (shot.setup) {
        const save = await cdp.eval(`(${fn(shot.setup, "setup")})(${JSON.stringify(base)})`);
        if (save) await cdp.eval(`localStorage.setItem("after-waking/save", ${JSON.stringify(save)})`);
        await cdp.load(BASE_URL + (shot.query ?? ""));
      }
      if (shot.steps) await cdp.eval(`(${fn(shot.steps, "steps")})()`);
      await sleep(shot.wait ?? 1500);
      if (shot.frames) {
        const dir = join(FRAMES, shot.name);
        rmSync(dir, { recursive: true, force: true });
        mkdirSync(dir, { recursive: true });
        const { count, every } = shot.frames;
        for (let i = 0; i < count; i++) {
          const t = Date.now();
          await cdp.png(join(dir, `${String(i).padStart(3, "0")}.png`));
          await sleep(Math.max(0, every - (Date.now() - t)));
        }
        console.log(`${count} frames`);
      } else {
        await cdp.png(join(OUT, `${shot.name}.png`));
        console.log("ok");
      }
    }
    ws.close();
  } finally {
    browser.kill();
    await sleep(1000);
    // The browser can hold its profile a moment after it exits; a leftover temp folder is harmless.
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    } catch {}
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => process.exit());
