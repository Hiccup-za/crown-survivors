// Derived player stats: base + hero + passives + endless + meta, adds then multipliers, then limits.
import type { Content, Effect } from "../content/schema.ts";
import type { Sim, Stats } from "./state.ts";

export function baseStats(c: Content, hero: string, curse: number): Stats {
  const h = c.heroes[hero];
  return {
    damage: 1, cooldown: 1, area: 1, magnet: 1, armor: 0, moveSpeed: 1, crit: c.player.crit,
    greed: 1 + c.stage.curse.greed * curse, xpGain: 1, maxHp: h.maxHp, rerolls: 0, choices: c.player.draft.choices, revives: 0,
  };
}

/** Effect lists with the level they apply at. */
export function statSources(c: Content, s: Pick<Sim, "hero" | "passives" | "endless" | "meta">): [Effect[], number][] {
  const out: [Effect[], number][] = [[c.heroes[s.hero].effects, 1]];
  for (const [k, lv] of Object.entries(s.passives)) if (c.passives[k]) out.push([c.passives[k].effects, lv]);
  for (const [k, n] of Object.entries(s.endless)) {
    const e = c.endless[k];
    if (!e) continue;
    // Past the soft cap each stack counts half.
    out.push([e.effects, Math.min(n, e.softCap) + Math.max(0, n - e.softCap) * 0.5]);
  }
  for (const [k, lv] of Object.entries(s.meta)) if (c.meta[k] && lv > 0) out.push([c.meta[k].effects, Math.min(lv, c.meta[k].maxLevel)]);
  return out;
}

export function computeStats(c: Content, s: Pick<Sim, "hero" | "passives" | "endless" | "meta" | "curse">): Stats {
  const st = baseStats(c, s.hero, s.curse);
  const src = statSources(c, s);
  for (const [effects, lv] of src) for (const e of effects) if (e.op === "add") st[e.stat] += e.value * lv;
  for (const [effects, lv] of src) for (const e of effects) if (e.op === "mul") st[e.stat] *= Math.pow(e.value, lv);
  for (const [k, lim] of Object.entries(c.player.statLimits) as [keyof Stats, { min?: number; max?: number }][]) {
    if (lim.min !== undefined) st[k] = Math.max(lim.min, st[k]);
    if (lim.max !== undefined) st[k] = Math.min(lim.max, st[k]);
  }
  st.armor = Math.floor(st.armor);
  return st;
}

/** Recomputes stats; max HP gains raise current HP by the same amount. */
export function refreshStats(sim: Sim): void {
  const prevMax = sim.stats ? sim.stats.maxHp : null;
  sim.stats = computeStats(sim.c, sim);
  const p = sim.player;
  if (prevMax === null) {
    p.maxHp = p.hp = sim.stats.maxHp;
  } else {
    const d = sim.stats.maxHp - prevMax;
    p.maxHp = sim.stats.maxHp;
    if (d > 0) p.hp += d;
    p.hp = Math.min(p.hp, p.maxHp);
  }
}

/** XP needed to go from level l to l+1. */
export function xpNeed(c: Content, l: number): number {
  const x = c.player.xpCurve;
  let v = x.base + x.perLevel * l;
  for (const s of x.steps) v += Math.max(0, l - s.after) * s.add;
  return Math.round(v);
}
