// Vite: the game (index.html) and Balance Studio (studio.html) as two pages.
// Dev server extras: /__studio/content reads and writes game/content/*.json so Studio edits land on disk
// (and hot-apply to open games), and /api is proxied to the API (vercel dev or production).
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

const CONTENT = resolve(import.meta.dirname, "content");
const FILES = ["heroes", "weapons", "passives", "enemies", "bosses", "stage", "player", "endless", "meta"];

function studioFiles(): Plugin {
  return {
    name: "studio-content-files",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__studio/content", async (req, res) => {
        const host = req.headers.host ?? "";
        if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) { res.statusCode = 403; return res.end("local only"); }
        try {
          if (req.method === "GET") {
            const out: Record<string, unknown> = {};
            for (const f of FILES) out[f] = JSON.parse(await readFile(join(CONTENT, `${f}.json`), "utf8"));
            res.setHeader("content-type", "application/json");
            return res.end(JSON.stringify(out));
          }
          if (req.method === "PUT") {
            let body = "";
            for await (const chunk of req) body += chunk;
            const data = JSON.parse(body) as Record<string, unknown>;
            const written: string[] = [];
            for (const f of FILES) {
              if (!(f in data)) continue;
              const next = JSON.stringify(data[f], null, 2) + "\n";
              const path = join(CONTENT, `${f}.json`);
              if ((await readFile(path, "utf8").catch(() => "")) !== next) { await writeFile(path, next); written.push(f); }
            }
            res.setHeader("content-type", "application/json");
            return res.end(JSON.stringify({ ok: true, written }));
          }
          res.statusCode = 405;
          res.end();
        } catch (e) {
          res.statusCode = 400;
          res.end(String(e));
        }
      });
    },
  };
}

export default defineConfig({
  base: process.env.BASE ?? "./",
  plugins: [studioFiles()],
  server: {
    port: 8799,
    proxy: { "/api": { target: process.env.API_TARGET ?? "https://crown-survivors.vercel.app", changeOrigin: true } },
  },
  build: {
    outDir: process.env.OUT_DIR ?? "dist",
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 1200,
    rollupOptions: { input: { game: resolve(import.meta.dirname, "index.html"), studio: resolve(import.meta.dirname, "studio.html") } },
  },
  worker: { format: "es" },
});
