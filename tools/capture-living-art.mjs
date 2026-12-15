/**
 * Living Key Art title screenshots + short MP4 clips.
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const art = "/opt/cursor/artifacts";
const port = 8769;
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
const tick = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

const waitLa = async () => {
  await page.waitForFunction(() => window.__dev?.getLa?.().ready === true, { timeout: 20000 });
  await page.waitForTimeout(1800);
  await tick();
};

const snap = async (filename, viewport, setup) => {
  const n0 = pageErrors.length;
  await page.setViewportSize(viewport);
  if (setup) await setup();
  await waitLa();
  if (pageErrors.length > n0) throw new Error(`${filename}: ${pageErrors.slice(n0).join(" | ")}`);
  const la = await page.evaluate(() => {
    const L = window.__dev.getLa();
    return { ready: L.ready, failed: L.failed, qual: window.__dev.titleQuality() };
  });
  if (!la.ready) throw new Error(`${filename}: LA not ready`);
  await page.screenshot({ path: join(art, filename) });
  return la;
};

const page = await browser.newPage();
page.on("pageerror", (e) => pageErrors.push(e.message));

await page.goto(`${base}?debug=1`);

const stdSetup = () =>
  page.evaluate(() => {
    window.__dev.clearTitleQualityForce();
    window.__dev.clearEvLiveMock();
    window.__dev.setScene("title");
  });

const harvestSetup = () =>
  page.evaluate(() => {
    window.__dev.clearTitleQualityForce();
    window.__dev.setEvLiveMockByKey("harvest");
    window.__dev.setScene("title");
  });

const sizes = [
  ["la-360x640.png", { width: 360, height: 640 }],
  ["la-390x844.png", { width: 390, height: 844 }],
  ["la-820x1180.png", { width: 820, height: 1180 }],
  ["la-1024x768.png", { width: 1024, height: 768 }],
  ["la-1280x800.png", { width: 1280, height: 800 }],
  ["la-1920x1080.png", { width: 1920, height: 1080 }],
  ["la-844x390.png", { width: 844, height: 390 }],
];

for (const [file, vp] of sizes) {
  await snap(file, vp, stdSetup);
}

await snap("la-390x844-harvest.png", { width: 390, height: 844 }, harvestSetup);
await snap("la-1280x800-harvest.png", { width: 1280, height: 800 }, harvestSetup);

for (const level of [0, 1, 2]) {
  await snap(`la-390x844-q${level}.png`, { width: 390, height: 844 }, () =>
    page.evaluate((lv) => {
      window.__dev.setTitleQualityLevel(lv);
      window.__dev.clearEvLiveMock();
      window.__dev.setScene("title");
    }, level),
  );
}

// Reduced motion
await snap("la-390x844-reduced-motion.png", { width: 390, height: 844 }, async () => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await stdSetup();
});

// Cold first frame (cache disabled)
const cold = await browser.newContext();
const cp = await cold.newPage();
cp.on("pageerror", (e) => pageErrors.push(e.message));
await cp.route("**/*", (route) => route.continue({ headers: { ...route.request().headers(), "cache-control": "no-cache" } }));
await cp.goto(`${base}?debug=1`, { waitUntil: "domcontentloaded" });
await cp.setViewportSize({ width: 390, height: 844 });
await cp.evaluate(() => window.__dev.setScene("title"));
await tick();
await cp.waitForTimeout(80);
await cp.screenshot({ path: join(art, "la-390x844-cold-first-frame.png") });
await cold.close();

await browser.close();
server.close();

if (pageErrors.length) {
  console.error(pageErrors.join("\n"));
  process.exit(1);
}
console.log("OK — living art captures in", art);