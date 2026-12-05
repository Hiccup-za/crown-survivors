// Headless runs and batch reports. Used by `npm run sim`, the Studio's Web Worker and the tests.
import type { Content } from "../content/schema.ts";
import { type BotOptions, botInput, botPick } from "./bot.ts";
import { choose } from "./draft.ts";
import { Rng, seedOf } from "./rng.ts";
import type { DeathCause } from "./state.ts";
import { newRun, step } from "./step.ts";

export interface RunSpec {
  hero: string;
  seed: number | string;
  curse?: number;
  meta?: Record<string, number>;
  bot: BotOptions;
  /** Stop after this many seconds of run time (safety cap). */
  maxTime?: number;
}

export interface RunReport {
  hero: string; seed: number; win: boolean; time: number; kills: number; level: number; gold: number;
  bosses: number; cause: DeathCause | null; levelAt: number[]; bossAt: Record<string, number>;
  offers: Record<string, number>; picks: Record<string, number>; build: { weapons: Record<string, number>; passives: Record<string, number>; evolved: string[] };
  damageBy: Record<string, number>; hpLowest: number; ticks: number; ms: number;
}

export function runOnce(c: Content, spec: RunSpec): RunReport {
  const seed = seedOf(spec.seed);
  const sim = newRun(c, { hero: spec.hero, seed, curse: spec.curse, meta: spec.meta });
  const bot = new Rng(seed ^ 0x5bd1e995);
  const maxTicks = Math.round((spec.maxTime ?? 1500) * 60);
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  while (!sim.over && sim.tick < maxTicks) {
    if (sim.draft) {
      choose(sim, botPick(sim, bot, spec.bot));
      continue;
    }
    step(sim, botInput(sim, bot, spec.bot.skill ?? 1));
    sim.events.length = 0;
  }
  const o = sim.over;
  return {
    hero: spec.hero, seed, win: !!o?.win, time: o?.time ?? sim.t, kills: sim.kills, level: sim.level, gold: o?.gold ?? sim.gold,
    bosses: sim.bossesDown, cause: o?.cause ?? null, levelAt: sim.log.levelAt, bossAt: sim.log.bossAt,
    offers: sim.log.offers, picks: sim.log.picks,
    build: { weapons: { ...sim.weapons }, passives: { ...sim.passives }, evolved: Object.keys(sim.evolved) },
    damageBy: sim.log.damageBy, hpLowest: sim.log.hpLowest, ticks: sim.tick,
    ms: (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0,
  };
}

export interface BatchSummary {
  runs: number;
  winRate: number;
  time: { p10: number; p50: number; p90: number; mean: number };
  deathMinute: Record<number, number>;
  causes: Record<string, number>;
  bossReach: Record<string, number>;
  bossKillTime: Record<string, number>;
  levelAtMinute: Record<number, number>;
  heroes: Record<string, { runs: number; winRate: number; medianTime: number }>;
  items: Record<string, { offered: number; picked: number; pickRate: number; runsWith: number; winRateWith: number; winRateWithout: number }>;
  damageShare: Record<string, number>;
  msPerRun: number;
}

const pct = (xs: number[], p: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};

export function summarize(reports: RunReport[], bossIds: string[]): BatchSummary {
  const n = reports.length || 1;
  const wins = reports.filter((r) => r.win);
  const times = reports.map((r) => r.time);
  const deathMinute: Record<number, number> = {}, causes: Record<string, number> = {};
  for (const r of reports) if (!r.win) {
    const m = Math.floor(r.time / 60);
    deathMinute[m] = (deathMinute[m] ?? 0) + 1;
    causes[r.cause ?? "timeout"] = (causes[r.cause ?? "timeout"] ?? 0) + 1;
  }
  const bossReach: Record<string, number> = {}, bossKillTime: Record<string, number> = {};
  for (const id of bossIds) {
    const killed = reports.filter((r) => r.bossAt[id] !== undefined);
    bossReach[id] = killed.length / n;
    bossKillTime[id] = pct(killed.map((r) => r.bossAt[id]), 0.5);
  }
  // Median player level at each minute mark, over runs still alive then.
  const levelAtMinute: Record<number, number> = {};
  const maxMin = Math.ceil(Math.max(0, ...times) / 60);
  for (let m = 1; m <= maxMin; m++) {
    const lv = reports.filter((r) => r.time >= m * 60).map((r) => r.levelAt.filter((t) => t <= m * 60).length);
    if (lv.length) levelAtMinute[m] = pct(lv, 0.5);
  }
  const heroes: BatchSummary["heroes"] = {};
  for (const h of new Set(reports.map((r) => r.hero))) {
    const rs = reports.filter((r) => r.hero === h);
    heroes[h] = { runs: rs.length, winRate: rs.filter((r) => r.win).length / rs.length, medianTime: pct(rs.map((r) => r.time), 0.5) };
  }
  const items: BatchSummary["items"] = {};
  const keys = new Set<string>();
  for (const r of reports) for (const k of Object.keys(r.offers)) keys.add(k);
  for (const k of keys) {
    const offered = reports.reduce((a, r) => a + (r.offers[k] ?? 0), 0);
    const picked = reports.reduce((a, r) => a + (r.picks[k] ?? 0), 0);
    const withIt = reports.filter((r) => (r.picks[k] ?? 0) > 0), without = reports.filter((r) => !(r.picks[k] ?? 0));
    items[k] = {
      offered, picked, pickRate: offered ? picked / offered : 0, runsWith: withIt.length,
      winRateWith: withIt.length ? withIt.filter((r) => r.win).length / withIt.length : 0,
      winRateWithout: without.length ? without.filter((r) => r.win).length / without.length : 0,
    };
  }
  const dmg: Record<string, number> = {};
  let total = 0;
  for (const r of reports) for (const [k, v] of Object.entries(r.damageBy)) { dmg[k] = (dmg[k] ?? 0) + v; total += v; }
  for (const k of Object.keys(dmg)) dmg[k] /= total || 1;
  return {
    runs: reports.length, winRate: wins.length / n,
    time: { p10: pct(times, 0.1), p50: pct(times, 0.5), p90: pct(times, 0.9), mean: times.reduce((a, b) => a + b, 0) / n },
    deathMinute, causes, bossReach, bossKillTime, levelAtMinute, heroes, items, damageShare: dmg,
    msPerRun: reports.reduce((a, r) => a + r.ms, 0) / n,
  };
}

export function runBatch(c: Content, o: { heroes: string[]; runs: number; seedPrefix?: string; bot: BotOptions; curse?: number; maxTime?: number }, onRun?: (r: RunReport, i: number) => void): RunReport[] {
  const out: RunReport[] = [];
  for (let i = 0; i < o.runs; i++) {
    const hero = o.heroes[i % o.heroes.length];
    const r = runOnce(c, { hero, seed: `${o.seedPrefix ?? "bal"}-${i}`, bot: o.bot, curse: o.curse, maxTime: o.maxTime });
    out.push(r);
    onRun?.(r, i);
  }
  return out;
}
