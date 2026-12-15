/**
 * ~8s title intro+idle screen recordings at 390x844 and 1280x800.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const art = "/opt/cursor/artifacts";
const port = 8771;
const base = `http://127.0.0.1:${port}/index.html`;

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
for (const [name, viewport] of [
  ["la-intro-390x844.mp4", { width: 390, height: 844 }],
  ["la-intro-1280x800.mp4", { width: 1280, height: 800 }],
]) {
  const context = await browser.newContext({
    viewport,
    recordVideo: { dir: art, size: viewport },
  });
  const page = await context.newPage();
  await page.goto(`${base}?debug=1`);
  await page.evaluate(() => {
    window.__dev.clearEvLiveMock();
    window.__dev.clearTitleQualityForce();
    const L = window.__dev.getLa();
    L.t0 = null;
    L.frames = 0;
    L.faded = 0;
    document.getElementById("c").style.opacity = "0";
    window.__dev.setScene("title");
  });
  await page.waitForFunction(() => window.__dev.getLa().ready, { timeout: 25000 });
  await page.waitForTimeout(8000);
  const vidPath = await page.video().path();
  await context.close();
  await new Promise((res, rej) => {
    const ff = spawn(
      "ffmpeg",
      ["-y", "-i", vidPath, "-c:v", "libx264", "-pix_fmt", "yuv420p", join(art, name)],
      { stdio: "inherit" },
    );
    ff.on("exit", (c) => (c === 0 ? res() : rej(new Error("ffmpeg exit " + c))));
  });
  console.log("wrote", join(art, name));
}
await browser.close();
server.close();
console.log("OK — recordings done");