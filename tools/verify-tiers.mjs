/**
 * Headless verification for Higher Upgrade Tiers (PR 1).
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "beta");
const port = 8765;
const base = `http://127.0.0.1:${port}/index.html`;
const ART = process.env.ART || "/opt/cursor/artifacts";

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

const tap = async (x, y) => {
  await page.mouse.click(x, y);
  await page.waitForTimeout(450);
};

const oldSave = {
  gold: 50000,
  meta: { might: 10, hp: 10, armor: 3, speed: 5, magnet: 5, greed: 5, reroll: 3, choice: 1, revive: 1 },
  chars: [0],
  char: 0,
  runs: 5,
  tut: true,
};
await page.goto(`${base}?debug=1`);
await page.evaluate((save) => {
  localStorage.setItem("crownsurv_beta_v1", JSON.stringify(save));
  location.reload();
}, oldSave);
await page.waitForTimeout(1200);

// Meta Shop: buy Might 10→11, persist on reload
const buyResult = await page.evaluate(() => {
  const before = window.__dev.getS().gold;
  const cost = 90 * 11;
  window.__dev.shopBuy("might", cost, 0, 0);
  const after = window.__dev.getS();
  window.__dev.rawSave();
  return { before, afterGold: after.gold, might: after.meta.might, cost };
});
assert.equal(buyResult.might, 11);
assert.equal(buyResult.afterGold, buyResult.before - buyResult.cost);

await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForTimeout(900);
const afterReload = await page.evaluate(() => window.__dev.getS().meta.might);
assert.equal(afterReload, 11);

await tap(186, 480);
await page.waitForTimeout(500);
await page.screenshot({ path: `${ART}/meta-shop-higher-tiers.png` });

// Stat tables: evolved strictly beats unevolved at every level; post-evolution levels scale
const statChecks = await page.evaluate(() => {
  const out = { levels: [] };
  for (let l = 1; l <= 8; l++) {
    const b = window.__dev.wAt("bolt", l, false);
    const e = window.__dev.wAt("bolt", l, true);
    const o = window.__dev.wAt("orb", l, false);
    const oe = window.__dev.wAt("orb", l, true);
    out.levels.push({
      l,
      boltEvsB: e.dmg > b.dmg || e.n > b.n,
      orbEvsB: oe.n > o.n && oe.dmg > o.dmg,
    });
  }
  return out;
});
for (const row of statChecks.levels) assert.equal(row.boltEvsB, true, `bolt evo must beat base at Lv${row.l}`);
for (const row of statChecks.levels) assert.equal(row.orbEvsB, true, `orb evo must beat base at Lv${row.l}`);

await page.evaluate(() => {
  window.__dev.menu(1);
  window.__dev.do("run", "0");
});
await page.waitForTimeout(1000);

const evolveCheck = await page.evaluate(() => {
  const g = window.__dev.getG();
  g.w.bolt = 5;
  g.ps.tome = 1;
  g.evo = {};
  return window.__dev.cards().some((c) => c.kind === "e" && c.k === "bolt");
});
assert.equal(evolveCheck, true, "Lv5 + partner passive must offer evolution");

const powerCheck = await page.evaluate(() => {
  const g = window.__dev.getG();
  g.evo.bolt = 1;
  g.w.bolt = 5;
  const p5 = window.__dev.wAt("bolt", 5, true).dmg * window.__dev.wAt("bolt", 5, true).n;
  g.w.bolt = 6;
  const p6 = window.__dev.wAt("bolt", 6, true).dmg * window.__dev.wAt("bolt", 6, true).n;
  g.w.bolt = 8;
  const p8 = window.__dev.wAt("bolt", 8, true).dmg * window.__dev.wAt("bolt", 8, true).n;
  const u8 = window.__dev.wAt("bolt", 8, false).dmg * window.__dev.wAt("bolt", 8, false).n;
  return { p5, p6, p8, u8, p6gtp5: p6 > p5, p8gtp6: p8 > p6, p8gtu8: p8 > u8 };
});
assert.equal(powerCheck.p6gtp5, true);
assert.equal(powerCheck.p8gtp6, true);
assert.equal(powerCheck.p8gtu8, true);

// INF only when nothing is left to pick: everything at Lv8 and no fusion open
const infCheck = await page.evaluate(() => {
  const g = window.__dev.getG();
  window.__dev.do("max");
  const infWithFusionOpen = window.__dev.cards().some((c) => c.kind === "i");
  for (const k in window.__dev.MYTHIC) g.mythic[k] = 1;
  const pool = window.__dev.cards();
  return {
    infWithFusionOpen,
    allMax: Object.values(g.w).every((v) => v === 8) && Object.values(g.ps).every((v) => v === 8),
    onlyEndlessOrBonus: pool.every((c) => ["i", "x", "m", "w", "p", "e"].includes(c.kind)),
    hasInf: pool.some((c) => c.kind === "i"),
  };
});
assert.equal(infCheck.allMax, true);
assert.equal(infCheck.infWithFusionOpen, false);
assert.equal(infCheck.hasInf, true);
assert.equal(infCheck.onlyEndlessOrBonus, true);

// Lv6 level-up card + evolved name
await page.evaluate(() => {
  const g = window.__dev.getG();
  g.w.bolt = 6;
  g.ps.might = 6;
  g.evo.bolt = 1;
  window.__dev.openChoice("lvl");
  window.__dev.menu(0);
});
await page.waitForTimeout(500);
await page.screenshot({ path: `${ART}/inrun-lv6-upgrade.png` });
const lv6Card = await page.evaluate(() => {
  const g = window.__dev.getG();
  const card = g.choice.cards.find((c) => c.kind === "w" && c.k === "bolt");
  return card ? window.__dev.cardInfo(card).n : null;
});
assert.equal(lv6Card, "Royal Barrage");

// Insight rank 2 → 5 cards, no overlap with reroll
await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem("crownsurv_beta_v1") || "{}");
  raw.meta = Object.assign({ might: 0, hp: 0, speed: 0, magnet: 0, greed: 0, revive: 0, reroll: 0, choice: 0, armor: 0 }, raw.meta, { choice: 2 });
  localStorage.setItem("crownsurv_beta_v1", JSON.stringify(raw));
});
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForTimeout(800);
const fiveCards = await page.evaluate(() => {
  window.__dev.newRun();
  const poolLen = window.__dev.cards().length;
  const g = window.__dev.getG();
  g.w = {};
  g.ps = {};
  g.evo = {};
  window.__dev.openChoice("lvl");
  return { metaChoice: window.__dev.getS().meta.choice, poolLen, n: g.choice.cards.length, bounds: window.__dev.drawBounds() };
});
assert.equal(fiveCards.metaChoice, 2);
assert.equal(fiveCards.poolLen, 5);
assert.equal(fiveCards.n, 5);
assert.equal(fiveCards.bounds.overlap, false);
await page.waitForTimeout(400);
await page.screenshot({ path: `${ART}/inrun-5cards-insight2.png` });

// Revive meta rank 2
const rev = await page.evaluate(() => {
  window.__dev.getS().meta.revive = 2;
  window.__dev.newRun();
  return window.__dev.getG().revive;
});
assert.equal(rev, 2);

await browser.close();
server.close();

const errors = logs.filter((l) => !/favicon|404 \(Not Found\)/i.test(l));
if (errors.length) {
  console.error("Console errors:", errors.join("\n"));
  process.exit(1);
}
console.log("OK — all tier verification checks passed");
console.log({
  screenshots: [
    `${ART}/meta-shop-higher-tiers.png`,
    `${ART}/inrun-lv6-upgrade.png`,
    `${ART}/inrun-5cards-insight2.png`,
  ],
});