/**
 * Measure title draw frame times (avg + p95 over N frames).
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const port = 8770;
const base = `http://127.0.0.1:${port}/index.html`;
const N = 300;

const server = createServer((req, res) => {
  const path = req.url === "/" ? "/index.html" : req.url.split("?")[0];
  const file = join(root, path.replace(/^\//, "") || "index.html");
  try {
    const body = readFileSync(file);
    if (!res.headersSent) res.writeHead(200, { "Content-Type": "text/html" });
    res.end(body);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end("not found");
  }
});
await new Promise((r) => server.listen(port, r));

const browser = await chromium.launch();
for (const { label, viewport, deviceScaleFactor } of [
  { label: "390x844@2x", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
  { label: "1920x1080", viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
]) {
  const context = await browser.newContext({ viewport, deviceScaleFactor });
  const page = await context.newPage();
  await page.goto(`${base}?debug=1`);
  await page.waitForFunction(() => window.__dev.getLa().ready, { timeout: 25000 });
  await page.waitForTimeout(1500);
  const stats = await page.evaluate(async (frames) => {
    const times = [];
    for (let i = 0; i < frames; i++) {
      const t0 = performance.now();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const sum = times.reduce((a, b) => a + b, 0);
    const q = window.__dev.titleQuality();
    return {
      rafAvg: sum / times.length,
      rafP95: times[Math.floor(times.length * 0.95)],
      titleDrawMedianMs: q.median,
      qualityLevel: q.level,
      qual: q,
    };
  }, N);
  console.log(JSON.stringify({ label, ...stats }));
  await context.close();
}
await browser.close();
server.close();