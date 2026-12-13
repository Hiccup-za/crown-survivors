/**
 * Capture PR #26 roadmap screenshots @ 360×640.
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
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
await page.goto(`${base}?debug=1`);
const tick = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
await page.waitForTimeout(800);
await tick();

await page.screenshot({ path: `${art}/pr26-title-modes.png` });

await page.evaluate(() => {
  window.__dev.setScene("shop");
  shopTab = "forge";
});
await page.waitForTimeout(400);
await page.screenshot({ path: `${art}/pr26-shop-sinks.png` });

await page.evaluate(() => {
  window.__dev.newRun();
  window.__dev.getG().statsOpen = true;
});
await page.waitForTimeout(400);
await page.screenshot({ path: `${art}/pr26-stats-synergies.png` });

await page.evaluate(() => {
  const g = window.__dev.getG();
  g.w = { bolt: 8, zap: 8 };
  g.evo = { bolt: 1, zap: 1 };
  g.mythic = {};
  g.meta = g.meta || {};
  window.__dev.openChoice();
});
await page.waitForTimeout(500);
await page.screenshot({ path: `${art}/pr26-mythic-fusion.png` });

await page.evaluate(() => window.__dev.setScene("challenges"));
await page.waitForTimeout(400);
await page.screenshot({ path: `${art}/pr26-challenges.png` });

await page.evaluate(() => window.__dev.setScene("lb"));
await page.waitForTimeout(500);
await page.screenshot({ path: `${art}/pr26-leaderboards.png` });

await browser.close();
server.close();
console.log("Screenshots saved to", art);