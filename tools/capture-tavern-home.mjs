/**
 * Tavern Command Deck title screenshots (no seasonal / with seasonal / desktop).
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const art = "/opt/cursor/artifacts";
const port = 8768;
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
const page = await browser.newPage();
page.on("pageerror", (e) => pageErrors.push(e.message));

const tick = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const snap = async (path, viewport, setup) => {
  const n0 = pageErrors.length;
  await page.setViewportSize(viewport);
  if (setup) await setup();
  await tick();
  await page.waitForTimeout(500);
  if (pageErrors.length > n0) throw new Error(`${path}: ${pageErrors.slice(n0).join(" | ")}`);
  await page.screenshot({ path });
};

await page.goto(`${base}?debug=1`);
await page.waitForFunction(() => window.__dev.getLa().ready, { timeout: 25000 });
await page.waitForTimeout(1200);

await snap(`${art}/tavern-home-360x640-no-event.png`, { width: 360, height: 640 }, () =>
  page.evaluate(() => {
    window.__dev.clearEvLiveMock();
    window.__dev.setScene("title");
  }),
);

await snap(`${art}/tavern-home-390x844-no-event.png`, { width: 390, height: 844 }, () =>
  page.evaluate(() => {
    window.__dev.clearEvLiveMock();
    window.__dev.setScene("title");
  }),
);

await snap(`${art}/tavern-home-360x640-with-event.png`, { width: 360, height: 640 }, () =>
  page.evaluate(() => {
    window.__dev.setEvLiveMockByKey("harvest");
    window.__dev.setScene("title");
  }),
);

await snap(`${art}/tavern-home-1280x800.png`, { width: 1280, height: 800 }, () =>
  page.evaluate(() => {
    window.__dev.clearEvLiveMock();
    window.__dev.setScene("title");
  }),
);

await browser.close();
server.close();

if (pageErrors.length) {
  console.error(pageErrors.join("\n"));
  process.exit(1);
}
console.log("OK — tavern home screenshots saved to", art);