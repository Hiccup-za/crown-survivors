/**
 * Roadmap + tier regression @ 360×640 (Playwright).
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const port = 8766;
const base = `http://127.0.0.1:${port}/index.html`;

const server = createServer((req, res) => {
  const path = req.url === "/" ? "/index.html" : req.url.split("?")[0];
  const file = join(root, path.replace(/^\//, "") || "index.html");
  try {
    const body = readFileSync(file);
    const ext = file.split(".").pop();
    const type = ext === "html" ? "text/html" : ext === "js" ? "text/javascript" : "application/octet-stream";
    res.writeHead(200, { "Content-Type": type });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
});

await new Promise((r) => server.listen(port, r));

const tier = spawn("node", [join(dirname(fileURLToPath(import.meta.url)), "verify-tiers.mjs")], {
  stdio: "inherit",
  env: { ...process.env },
});
await new Promise((res, rej) => tier.on("exit", (c) => (c === 0 ? res() : rej(new Error("verify-tiers exit " + c)))));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const logs = [];
page.on("pageerror", (e) => logs.push(e.message));

await page.goto(`${base}?debug=1`);
await page.waitForTimeout(900);

const wpKeys = ["bolt", "zap", "orb", "rain", "aura", "boom", "lance", "frost", "chalice", "dagger"];
const wpCount = await page.evaluate((keys) => keys.filter((k) => window.__dev.WP_MAX && window.__dev.wAt(k, 8, true).dmg >= window.__dev.wAt(k, 8, false).dmg).length, wpKeys);
assert.equal(wpCount, wpKeys.length);

const slots = await page.evaluate(() => {
  const s = window.__dev.getS();
  s.meta.slotW = 4;
  s.meta.slotP = 4;
  window.__dev.save();
  return { w: window.__dev.slotCapW(), p: window.__dev.slotCapP() };
});
assert.equal(slots.w, 8);
assert.equal(slots.p, 8);

const mythic = await page.evaluate(() => {
  window.__dev.newRun();
  const g = window.__dev.getG();
  g.w = { bolt: 8, zap: 8 };
  g.evo = { bolt: 1, zap: 1 };
  return window.__dev.mythicKey();
});
assert.equal(mythic, "tempest");

const chal = await page.evaluate(() => {
  const a = window.__dev.chalSeed("daily", new Date("2026-12-13T12:00:00.000Z"));
  const b = window.__dev.chalSeed("daily", new Date("2026-12-13T15:00:00.000Z"));
  return { same: a.id === b.id, obj: !!a.obj };
});
assert.equal(chal.same, true);
assert.equal(chal.obj, true);

await page.evaluate(() => window.__dev.setScene("challenges"));
await page.waitForTimeout(500);
const onChal = await page.evaluate(() => window.__dev.getScene() === "challenges");
assert.equal(onChal, true);

await page.evaluate(() => window.__dev.setScene("lb"));
await page.waitForTimeout(500);
const onLb = await page.evaluate(() => window.__dev.getScene() === "lb");
assert.equal(onLb, true);

await browser.close();
server.close();

if (logs.length) {
  console.error(logs.join("\n"));
  process.exit(1);
}
console.log("OK — verify-all passed (tiers + roadmap smoke)");