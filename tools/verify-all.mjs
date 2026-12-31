/**
 * Full roadmap smoke + layout overlap checks @ 360×640 and 390×844.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "beta");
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
const page = await browser.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));

const tick = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

const visit = async (label, fn) => {
  const n0 = pageErrors.length;
  await fn();
  await tick();
  await page.waitForTimeout(350);
  if (pageErrors.length > n0) {
    throw new Error(`${label}: ${pageErrors.slice(n0).join(" | ")}`);
  }
};

const checkOverlaps = async (scene, viewport) => {
  await page.setViewportSize(viewport);
  await visit(`${scene}@${viewport.width}x${viewport.height}`, async () => {
    await page.evaluate((sc) => {
      if (sc === "title") {
        window.__dev.clearEvLiveMock();
      }
      window.__dev.setScene(sc);
    }, scene);
    if (scene === "title") {
      await page.waitForFunction(() => window.__dev.getLa().ready, { timeout: 25000 });
      await page.waitForTimeout(1200);
    }
  });
  const result = await page.evaluate((sc) => {
    const btns = window.__dev.getBtns();
    const eps = 0.5;
    const overlaps = (a, b) =>
      a.x + a.w > b.x + eps &&
      b.x + b.w > a.x + eps &&
      a.y + a.h > b.y + eps &&
      b.y + b.h > a.y + eps;
    const pairs = [];
    for (let i = 0; i < btns.length; i++) {
      for (let j = i + 1; j < btns.length; j++) {
        if (overlaps(btns[i], btns[j])) pairs.push(`${btns[i].k} vs ${btns[j].k}`);
      }
    }
    let titleGold = null;
    if (sc === "title") {
      const lay = window.__dev.getTitleLayout();
      const deckBtns = lay ? btns.filter((b) => b.y >= lay.deckTop - 1) : [];
      const minDeckBtnTop = deckBtns.length ? Math.min(...deckBtns.map((b) => b.y)) : lay?.deckTop ?? 0;
      titleGold = lay
        ? {
            goldBottom: lay.goldBottom,
            deckTop: lay.deckTop,
            stageTop: lay.stageTop,
            minDeckBtnTop,
            ok:
              lay.goldBottom + eps < lay.deckTop &&
              lay.stageTop + eps < lay.deckTop &&
              lay.deckTop + eps <= minDeckBtnTop,
          }
        : { ok: false };
    }
    let titleArt = null;
    if (sc === "title") {
      const lay = window.__dev.getTitleLayout();
      const la = window.__dev.getLa();
      const c = document.getElementById("c");
      const ctx = c.getContext("2d");
      const sx = Math.floor(c.width * 0.45);
      const sy = Math.floor(c.height * (lay ? lay.stageTop / innerHeight : 0.2));
      const d = ctx.getImageData(sx, sy, 1, 1).data;
      const hex = (d[0] << 16) | (d[1] << 8) | d[2];
      const tanish = d[0] > 200 && d[1] > 170 && d[2] < 140;
      const plainChecker = hex === 0xd7b67c || hex === 0xcaa669 || hex === 0xe6c48a;
      titleArt = {
        ready: la.ready,
        rgb: [d[0], d[1], d[2]],
        plainChecker,
        ok: la.ready && !plainChecker && !tanish,
      };
    }
    return { pairs, titleGold, titleArt };
  }, scene);
  if (scene === "title" && result.titleArt && !result.titleArt.ok) {
    throw new Error(
      `title art pixel check ${viewport.width}x${viewport.height}: ${JSON.stringify(result.titleArt)}`,
    );
  }
  if (result.pairs.length) {
    throw new Error(`overlap ${scene} ${viewport.width}x${viewport.height}: ${result.pairs.join("; ")}`);
  }
  if (result.titleGold && !result.titleGold.ok) {
    throw new Error(
      `title gold pill overlaps buttons ${viewport.width}x${viewport.height}: goldBottom=${result.titleGold.goldBottom} minBtnTop=${result.titleGold.minBtnTop}`,
    );
  }
};

await page.goto(`${base}?debug=1`);
await page.waitForTimeout(700);

const wpKeys = ["bolt", "zap", "orb", "rain", "aura", "boom", "lance", "frost", "chalice", "dagger"];
await page.setViewportSize({ width: 360, height: 640 });
const wpCount = await page.evaluate((keys) => keys.filter((k) => window.__dev.wAt(k, 8, true).dmg >= window.__dev.wAt(k, 8, false).dmg).length, wpKeys);
assert.equal(wpCount, wpKeys.length);

const titleViewports = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 820, height: 1180 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
  { width: 844, height: 390 },
];
for (const vp of titleViewports) await checkOverlaps("title", vp);
for (const vp of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]) {
  for (const sc of ["shop", "challenges", "lb"]) await checkOverlaps(sc, vp);
}

const primeTitle = (mockEvent) =>
  page.evaluate((mock) => {
    if (mock) window.__dev.setEvLiveMockByKey("harvest");
    else window.__dev.clearEvLiveMock();
    window.__dev.setScene("title");
  }, mockEvent);

const titleNav = async (vp, mockEvent, clicks) => {
  await page.setViewportSize(vp);
  await visit(`title-nav@${vp.width}x${vp.height}`, () => primeTitle(mockEvent));
  for (const [pat, expect] of clicks) {
    await primeTitle(mockEvent);
    await tick();
    const ok = await page.evaluate((p) => window.__dev.clickBtn(p), pat);
    assert.ok(ok, `title button missing: ${pat}`);
    await page.waitForFunction((exp) => window.__dev.getScene() === exp, expect, { timeout: 3000 });
    await tick();
  }
};

await titleNav({ width: 360, height: 640 }, false, [
  ["plate", "chars"],
  ["daily", "challenges"],
  ["navchars", "chars"],
  ["navshop", "shop"],
  ["navcodex", "codex"],
  ["navlb", "lb"],
  ["navevents", "events"],
  ["play", "play"],
  ["endless", "play"],
]);

await titleNav({ width: 360, height: 640 }, true, [
  ["classic", "play"],
  ["play", "play"],
]);

// Settings is a dialog over the page, not a scene
await primeTitle(false);
await tick();
assert.ok(await page.evaluate(() => window.__dev.clickBtn("gear")), "title button missing: gear");
await tick();
assert.equal(await page.evaluate(() => window.__dev.getDlg()), "settings");
assert.ok(await page.evaluate(() => window.__dev.getBtns().some((b) => b.k === "dlgx") && window.__dev.clickBtn("dlgx")));

await page.setViewportSize({ width: 360, height: 640 });

for (const tab of ["upgrades", "blessings", "cosmetics", "forge"]) {
  await visit(`shop:${tab}`, () => page.evaluate(() => window.__dev.setScene("shop")));
  assert.ok(await page.evaluate((t) => window.__dev.clickBtn(`sh${t}`), tab), `shop tab missing: ${tab}`);
  await visit(`shop tab:${tab}`, () => tick());
}

await visit("challenges", () => page.evaluate(() => window.__dev.setScene("challenges")));
await visit("lb", () => page.evaluate(() => window.__dev.setScene("lb")));
await visit("codex", () => page.evaluate(() => window.__dev.setScene("codex")));

await visit("play:hud", () =>
  page.evaluate(() => {
    const s = window.__dev.getS();
    s.meta.slotW = 4;
    s.meta.slotP = 4;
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

await visit("play:mythic", () =>
  page.evaluate(() => {
    const g = window.__dev.getG();
    g.w = { bolt: 8, zap: 8 };
    g.evo = { bolt: 1, zap: 1 };
    g.mythic = {};
    g.choice = null;
    window.__dev.openChoice();
  }),
);

const mythic = await page.evaluate(() => {
  const g = window.__dev.getG();
  g.w = { bolt: 8, zap: 8 };
  g.evo = { bolt: 1, zap: 1 };
  return window.__dev.mythicKey();
});
assert.equal(mythic, "tempest");

const mythicDesc = await page.evaluate(() => {
  const mk = window.__dev.mythicKey();
  const c = { kind: "m", k: mk };
  return window.__dev.cardInfo(c).d;
});
assert.ok(!mythicDesc.includes("…"), `mythic desc must not truncate: ${mythicDesc}`);

await browser.close();
server.close();

if (pageErrors.length) {
  console.error(pageErrors.join("\n"));
  process.exit(1);
}
console.log("OK: verify-all passed (all scenes, zero pageerrors, zero overlaps)");
