/**
 * Capture PR #26 roadmap screenshots @ 360×640 (fails on any pageerror).
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const art = "/opt/cursor/artifacts";
const port = 8767;
const base = `http://127.0.0.1:${port}/index.html`;

const server = createServer((req, res) => {
  const path = req.url === "/" ? "/index.html" : req.url.split("?")[0];
  const file = join(root, path.replace(/^\//, "") || "index.html");
  try {
    const body = readFileSync(file);
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
});

await new Promise((r) => server.listen(port, r));
const pageErrors = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
page.on("pageerror", (e) => pageErrors.push(e.message));

const tick = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const snap = async (path, setup) => {
  const n0 = pageErrors.length;
  if (setup) await setup();
  await tick();
  await page.waitForTimeout(450);
  if (pageErrors.length > n0) throw new Error(`${path}: ${pageErrors.slice(n0).join(" | ")}`);
  await page.screenshot({ path });
};

await page.goto(`${base}?debug=1`);
await page.waitForTimeout(700);

await snap(`${art}/pr26-title-modes.png`, () =>
  page.evaluate(() => {
    window.__dev.clearEvLiveMock?.();
    window.__dev.setScene("title");
  }),
);

await snap(`${art}/pr26-hero-picker.png`, () => page.evaluate(() => window.__dev.setScene("chars")));

await snap(`${art}/pr26-codex.png`, () => page.evaluate(() => window.__dev.setScene("codex")));

await snap(`${art}/pr26-shop-sinks.png`, () =>
  page.evaluate(() => {
    shopTab = "forge";
    window.__dev.setScene("shop");
  }),
);

await snap(`${art}/pr26-stats-synergies.png`, () =>
  page.evaluate(() => {
    window.__dev.newRun();
    const g = window.__dev.getG();
    g.slotW = 8;
    g.slotP = 8;
    ["bolt", "zap", "orb", "rain", "lance", "frost"].forEach((w, i) => {
      g.w[w] = i + 1;
    });
    ["might", "tome", "haste", "vamp", "thorns", "pierce"].forEach((p, i) => {
      g.ps[p] = i + 1;
    });
    g.statsOpen = true;
  }),
);

await snap(`${art}/pr26-mythic-fusion.png`, () =>
  page.evaluate(() => {
    window.__dev.newRun();
    const g = window.__dev.getG();
    g.w = { bolt: 8, zap: 8 };
    g.evo = { bolt: 1, zap: 1 };
    g.mythic = {};
    window.__dev.openChoice();
  }),
);

await snap(`${art}/pr26-challenges.png`, () => page.evaluate(() => window.__dev.setScene("challenges")));

await snap(`${art}/pr26-leaderboards.png`, () => page.evaluate(() => window.__dev.setScene("lb")));

await browser.close();
server.close();

if (pageErrors.length) {
  console.error(pageErrors.join("\n"));
  process.exit(1);
}
console.log("Screenshots saved to", art);