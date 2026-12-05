// Derived numbers the Studio shows next to the raw data: DPS per weapon level, enemy HP over time,
// time-to-kill, XP pacing. Pure functions of content, so they recompute on every edit.
import { type Content, curveAt, type WeaponLevel } from "../content/schema.ts";
import { xpNeed } from "../sim/stats.ts";

/** Single-target damage per second for one weapon level, before player stats. */
export function weaponDps(kind: string, L: WeaponLevel): number {
  const cd = L.cooldown ?? 1, n = L.count ?? 1;
  switch (kind) {
    case "projectile": return (L.damage * n) / cd;
    case "boomerang": return (L.damage * n * 2) / cd; // out and back
    case "orbit": return L.damage / (L.rehit ?? 0.4) * Math.min(1, n / 3); // a coin passes an enemy ~n/3 of rehit windows
    case "aura": return L.damage / (L.tick ?? 0.5);
    case "pool": return (L.damage / (L.tick ?? 0.4)) * Math.min(1, ((L.life ?? 2.6) * n) / cd);
    case "strike": return (L.damage * Math.min(n, 1)) / cd;
    default: return L.damage;
  }
}

/** Damage per second summed over a crowd (everything in reach is hit). */
export function weaponCrowdDps(kind: string, L: WeaponLevel): number {
  const cd = L.cooldown ?? 1, n = L.count ?? 1;
  switch (kind) {
    case "projectile": return (L.damage * n * (L.pierce ?? 1)) / cd;
    case "strike": return (L.damage * n * (1 + (L.chainRadius ? 2 * (L.chainFactor ?? 0.5) : 0))) / cd;
    case "aura": return (L.damage / (L.tick ?? 0.5)) * Math.max(1, ((L.radius ?? 40) / 12) ** 2 * 0.35);
    case "pool": return (L.damage / (L.tick ?? 0.4)) * ((L.life ?? 2.6) * n) / cd * Math.max(1, ((L.radius ?? 30) / 12) ** 2 * 0.35);
    default: return weaponDps(kind, L) * 3;
  }
}

export interface WeaponRow { level: string; dps: number; crowd: number; gain: number }
export function weaponTable(c: Content, id: string): WeaponRow[] {
  const w = c.weapons[id];
  const rows: WeaponRow[] = [];
  let prev = 0;
  w.levels.forEach((L, i) => {
    const dps = weaponDps(w.kind, L);
    rows.push({ level: `L${i + 1}`, dps, crowd: weaponCrowdDps(w.kind, L), gain: prev ? dps / prev - 1 : 0 });
    prev = dps;
  });
  const e = weaponDps(w.kind, w.evolved);
  rows.push({ level: "EVO", dps: e, crowd: weaponCrowdDps(w.kind, w.evolved), gain: prev ? e / prev - 1 : 0 });
  return rows;
}

export const enemyHpAt = (c: Content, id: string, seconds: number) => c.enemies[id].hp * curveAt(c.stage.enemyScaling.hp, seconds);

/** Seconds to kill one enemy at time t with a weapon level (single-target DPS, no stats). */
export const ttk = (c: Content, weapon: string, level: number, enemy: string, seconds: number) => {
  const w = c.weapons[weapon];
  const L = level > w.levels.length ? w.evolved : w.levels[level - 1];
  return enemyHpAt(c, enemy, seconds) / Math.max(1e-6, weaponDps(w.kind, L));
};

export function scalingSeries(c: Content, maxMin = 15) {
  const pts = (fn: (s: number) => number) => Array.from({ length: maxMin * 4 + 1 }, (_, i) => [i / 4, fn(i * 15)] as [number, number]);
  const sc = c.stage.enemyScaling;
  return {
    hp: pts((s) => curveAt(sc.hp, s)),
    speed: pts((s) => curveAt(sc.speed, s)),
    damage: pts((s) => curveAt(sc.damage, s)),
    spawn: pts((s) => curveAt(c.stage.spawnRate, s)),
  };
}

export function xpSeries(c: Content, maxLevel = 60) {
  let total = 0;
  const per: [number, number][] = [], cum: [number, number][] = [];
  for (let l = 1; l <= maxLevel; l++) {
    const n = xpNeed(c, l);
    total += n;
    per.push([l, n]);
    cum.push([l, total]);
  }
  return { per, cum };
}

/** XP on the field per minute if every spawn dies: spawn rate × mean pool XP. A rough supply curve. */
export function xpSupply(c: Content, maxMin = 15): [number, number][] {
  const out: [number, number][] = [];
  for (let m = 0; m <= maxMin; m++) {
    const s = m * 60;
    const pool: Record<string, number> = {};
    for (const p of c.stage.pools) if (s > p.from) for (const [k, w] of Object.entries(p.add)) pool[k] = (pool[k] ?? 0) + w;
    const tw = Object.values(pool).reduce((a, b) => a + b, 0) || 1;
    const meanXp = Object.entries(pool).reduce((a, [k, w]) => a + (c.enemies[k]?.xp ?? 0) * w, 0) / tw;
    out.push([m, curveAt(c.stage.spawnRate, s) * 60 * meanXp]);
  }
  return out;
}
