/**
 * Headless verification for Higher Upgrade Tiers (PR 1).
 * Serves public/ locally and captures Meta Shop + in-run Lv6+ screenshots.
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const port = 8765;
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

const browser = await chromium.launch();
const logs = [];
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
page.on("console", (m) => {
  if (m.type() === "error") logs.push(`[console] ${m.text()}`);
});
page.on("pageerror", (e) => logs.push(`[page] ${e.message}`));

const oldSave = {
  gold: 50000,
  meta: { might: 10, hp: 10, armor: 3, speed: 5, magnet: 5, greed: 5, reroll: 3, choice: 1, revive: 1 },
  chars: [0],
  char: 0,
  runs: 5,
  tut: true,
};
const tap = async (x, y) => {
  await page.mouse.click(x, y);
  await page.waitForTimeout(450);
};

await page.goto(`${base}?debug=1`);
await page.evaluate((save) => {
  localStorage.setItem("crownsurv_classic_v1", JSON.stringify(save));
  location.reload();
}, oldSave);
await page.waitForTimeout(1200);

// Title → Meta Shop (UPGRADES button, 360×640 layout)
await tap(186, 480);
await page.waitForTimeout(600);
const shopShot = "/opt/cursor/artifacts/meta-shop-higher-tiers.png";
await page.screenshot({ path: shopShot, fullPage: false });

await page.evaluate(() => {
  window.__dev.menu(1);
  window.__dev.do("run", "0");
});
await page.waitForTimeout(1200);

await page.evaluate(() => {
  const g = window.__dev.getG();
  g.w.bolt = 6;
  g.ps.might = 6;
  g.evo = {};
  window.__dev.openChoice("lvl");
  window.__dev.menu(0);
});
await page.waitForTimeout(500);
const lvlShot = "/opt/cursor/artifacts/inrun-lv6-upgrade.png";
await page.screenshot({ path: lvlShot, fullPage: false });

const checks = await page.evaluate(() => {
  const META = window.__dev.getMETA();
  const g = window.__dev.getG();
  return {
    metaMightMax: META.find((m) => m[0] === "might")[4],
    totalMetaMax: META.reduce((a, m) => a + m[4], 0),
    shopMight: window.__dev.getS().meta.might,
    wpMax: window.__dev.WP_MAX,
    hasLv7Bolt: window.__dev.cards().some((c) => c.kind === "w" && c.k === "bolt" && c.lv === 7),
    boltLv: g?.w?.bolt,
    passiveLv: g?.ps?.might,
    choiceOpen: !!g?.choice,
  };
});

await browser.close();
server.close();

const errors = logs.filter((l) => !/favicon|404 \(Not Found\)/i.test(l));
if (errors.length) {
  console.error("Console errors:", errors.join("\n"));
  process.exit(1);
}
if (checks.metaMightMax !== 20 || checks.totalMetaMax !== 85) {
  console.error("META caps wrong:", checks);
  process.exit(1);
}
if (checks.wpMax !== 8 || checks.boltLv !== 6 || checks.passiveLv !== 6) {
  console.error("In-run levels wrong:", checks);
  process.exit(1);
}
console.log("OK", { checks, shopShot, lvlShot });