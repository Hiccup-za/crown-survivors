// Headless balance sweep from the command line (or CI).
//   npm run sim                                  48 runs, all heroes, greedy bot
//   npm run sim -- --runs 200 --heroes king-cube --policy random
//   npm run sim -- --against main                same seeds on main's content files, side by side
//   npm run sim -- --patch my-patch.json         merge a Studio/remote-config patch first
// Writes sim-reports/<hash>.json and prints a markdown summary.
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CONTENT_FILES, rawDefaults } from "../src/content/index.ts";
import { type Content, contentHash, mergePatch, parseContent } from "../src/content/schema.ts";
import { type BatchSummary, runBatch, summarize } from "../src/sim/headless.ts";
import type { PickPolicy } from "../src/sim/bot.ts";

const args = process.argv.slice(2);
const opt = (name: string, def?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const load = (raw: unknown, label: string): Content => {
  const r = parseContent(raw);
  if (!r.ok) { console.error(`${label} content is invalid:\n` + r.issues.join("\n")); process.exit(1); }
  return r.content;
};

let raw: unknown = structuredClone(rawDefaults);
if (opt("patch")) raw = mergePatch(raw, JSON.parse(readFileSync(opt("patch")!, "utf8")));
const content = load(raw, "current");
const runs = Number(opt("runs", "48"));
const heroes = (opt("heroes") ?? Object.keys(content.heroes).join(",")).split(",");
const bot = { policy: (opt("policy", "greedy") as PickPolicy), skill: Number(opt("skill", "1")) };

function batch(c: Content, label: string): BatchSummary {
  const t0 = Date.now();
  const reports = runBatch(c, { heroes, runs, bot }, (_, i) => process.stderr.write(`\r${label}: ${i + 1}/${runs}`));
  process.stderr.write(`\r${label}: ${runs} runs in ${((Date.now() - t0) / 1000).toFixed(1)}s\n`);
  return summarize(reports, Object.keys(c.bosses));
}

const cur = batch(content, "current");
let base: BatchSummary | null = null;
const against = opt("against");
if (against) {
  const baseRaw: Record<string, unknown> = {};
  for (const f of CONTENT_FILES) baseRaw[f] = JSON.parse(execSync(`git show ${against}:game/content/${f}.json`, { encoding: "utf8" }));
  base = batch(load(baseRaw, against), against);
}

const pct = (v: number) => `${(v * 100).toFixed(0)}%`;
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const col = (f: (s: BatchSummary) => string) => (base ? `| ${f(base)} | ${f(cur)} |` : `| ${f(cur)} |`);
const lines = [
  `## Balance sim · ${contentHash(content)} · ${runs} runs · ${heroes.join(", ")} · bot ${bot.policy}`,
  "",
  base ? `| | ${against} | current |\n|---|---|---|` : "| | current |\n|---|---|",
  `| Win rate ${col((s) => pct(s.winRate))}`,
  `| Median run ${col((s) => mmss(s.time.p50))}`,
  `| Unluckiest 10% ${col((s) => mmss(s.time.p10))}`,
  ...Object.keys(content.bosses).map((b) => `| Beat ${content.bosses[b].name} ${col((s) => pct(s.bossReach[b] ?? 0))}`),
  ...Object.keys(cur.heroes).map((h) => `| ${h} win rate ${col((s) => pct(s.heroes[h]?.winRate ?? 0))}`),
  "",
  "Deaths by minute (current): " + Object.entries(cur.deathMinute).map(([m, n]) => `${m}′×${n}`).join(" "),
  "",
  "| Item | pick rate | win with | win without |",
  "|---|---|---|---|",
  ...Object.entries(cur.items).sort((a, b) => b[1].pickRate - a[1].pickRate).map(([k, v]) => `| ${k} | ${pct(v.pickRate)} | ${pct(v.winRateWith)} | ${pct(v.winRateWithout)} |`),
];
console.log(lines.join("\n"));
const dir = join(import.meta.dirname, "..", "sim-reports");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${contentHash(content)}.json`), JSON.stringify({ current: cur, base, runs, heroes, bot }, null, 2));
