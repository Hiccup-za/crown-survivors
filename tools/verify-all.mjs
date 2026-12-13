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

const slots = await page.evaluate(() => {
  const s = window.__dev.getS();
  s.meta.slotW = 4;
  s.meta.slotP = 3;
  window.__dev.save();
  return { w: window.__dev.slotCapW(), p: window.__dev.slotCapP() };
});
assert.equal(slots.w, 8);
assert.equal(slots.p, 7);

const weapons = await page.evaluate(() => {
  const keys = ["lance", "frost", "chalice", "dagger"];
  return keys.map((k) => {
    const b = window.__dev.wAt(k, 8, false);
    const e = window.__dev.wAt(k, 8, true);
    return { k, ok: e.dmg >= b.dmg };
  });
});
for (const w of weapons) assert.equal(w.ok, true, `${w.k} evo Lv8 should be >= base`);

const chal = await page.evaluate(() => {
  const a = window.__dev.chalSeed("daily", new Date("2026-12-13T12:00:00.000Z"));
  const b = window.__dev.chalSeed("daily", new Date("2026-12-13T15:00:00.000Z"));
  return { same: a.id === b.id && a.seed === b.seed, label: a.label };
});
assert.equal(chal.same, true);
assert.ok(chal.label);

await browser.close();
server.close();

if (logs.length) {
  console.error(logs.join("\n"));
  process.exit(1);
}
console.log("OK — verify-all passed (tiers + roadmap smoke)");