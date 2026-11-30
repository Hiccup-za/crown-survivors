// Player weapons. Six data-driven kinds; every number comes from content/weapons.json.
import type { WeaponLevel } from "../content/schema.ts";
import { hurtEnemy, nearestEnemy } from "./combat.ts";
import { F_ALIVE, F_HIDDEN, type Sim } from "./state.ts";

export function weaponLevel(sim: Sim, id: string): WeaponLevel | null {
  const lv = sim.weapons[id];
  if (!lv) return null;
  const w = sim.c.weapons[id];
  if (!w) return null;
  return sim.evolved[id] ? w.evolved : w.levels[Math.min(lv, w.levels.length) - 1];
}

/** Calls fn for each alive, visible enemy whose body overlaps the circle. */
function eachInCircle(sim: Sim, x: number, y: number, r: number, fn: (i: number) => void): void {
  const en = sim.en;
  sim.grid.query(x, y, r + 50, (i) => {
    if (!(en.flags[i] & F_ALIVE) || en.flags[i] & F_HIDDEN) return;
    const rr = r + en.r[i];
    if ((en.x[i] - x) ** 2 + (en.y[i] - y) ** 2 < rr * rr) fn(i);
  });
}

export function fireWeapons(sim: Sim, dt: number): void {
  const p = sim.player, s = sim.stats, rng = sim.rng, en = sim.en;
  for (const k in sim.cooldowns) sim.cooldowns[k] -= dt;
  sim.orbit.coins.length = 0;
  sim.aura.radius = 0;
  for (const id of Object.keys(sim.weapons)) {
    const L = weaponLevel(sim, id);
    if (!L) continue;
    const kind = sim.c.weapons[id].kind;
    const ready = !(sim.cooldowns[id] > 0);
    const cd = (L.cooldown ?? 1) * s.cooldown;
    const n = L.count ?? 1;

    if (kind === "projectile" && ready) {
      const t = nearestEnemy(sim, p.x, p.y, (L.range ?? 150) * s.area);
      sim.cooldowns[id] = cd;
      if (t < 0) continue;
      const a0 = Math.atan2(en.y[t] - p.y, en.x[t] - p.x), sp = L.speed ?? 300;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i - (n - 1) / 2) * (L.spread ?? 0.16);
        sim.shots.push({
          weapon: id, kind: "bolt", x: p.x, y: p.y, px: p.x, py: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          dmg: L.damage, r: (L.radius ?? 5) * s.area, life: L.life ?? 1.2, age: 0, pierce: L.pierce ?? 1, kb: L.knockback ?? 0,
          hits: [], rehit: 0, rehitAt: new Map(), returnSpeed: 0, ang: a,
        });
      }
      sim.events.push({ t: "fire", weapon: id });
    } else if (kind === "boomerang" && ready) {
      sim.cooldowns[id] = cd;
      const t = nearestEnemy(sim, p.x, p.y, (L.range ?? 150) * s.area);
      const a0 = t >= 0 ? Math.atan2(en.y[t] - p.y, en.x[t] - p.x) : rng.angle(), sp = L.speed ?? 240;
      for (let i = 0; i < n; i++) {
        const a = a0 + (n > 1 ? (i * Math.PI * 2) / n : 0);
        sim.shots.push({
          weapon: id, kind: "boom", x: p.x, y: p.y, px: p.x, py: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          dmg: L.damage, r: (L.radius ?? 9) * s.area, life: L.life ?? 1.6, age: 0, pierce: 1e9, kb: L.knockback ?? 0,
          hits: [], rehit: L.rehit ?? 0.35, rehitAt: new Map(), returnSpeed: L.returnSpeed ?? 600, ang: a,
        });
      }
      sim.events.push({ t: "fire", weapon: id });
    } else if (kind === "orbit") {
      sim.orbit.angle += dt * (L.spin ?? 3);
      const R = (L.orbitRadius ?? 48) * s.area, hr = (L.radius ?? 8) * s.area;
      for (let i = 0; i < n; i++) {
        const a = sim.orbit.angle + (i * Math.PI * 2) / n, ox = p.x + Math.cos(a) * R, oy = p.y + Math.sin(a) * R;
        sim.orbit.coins.push({ x: ox, y: oy });
        eachInCircle(sim, ox, oy, hr, (e) => {
          if (en.orbHitT[e] > sim.t) return;
          en.orbHitT[e] = sim.t + (L.rehit ?? 0.4);
          hurtEnemy(sim, e, L.damage, id, L.knockback ?? 0, en.x[e] - p.x, en.y[e] - p.y);
        });
      }
    } else if (kind === "pool" && ready) {
      sim.cooldowns[id] = cd;
      const range = L.range ?? 250, sc = L.scatter ?? 100;
      for (let i = 0; i < n; i++) {
        let tx = p.x + rng.range(-sc, sc), ty = p.y + rng.range(-sc, sc);
        if (en.listN) {
          const e = en.list[rng.int(en.listN)];
          if (en.flags[e] & F_ALIVE && (en.x[e] - p.x) ** 2 + (en.y[e] - p.y) ** 2 < range * range) { tx = en.x[e]; ty = en.y[e]; }
        }
        sim.pools.push({ weapon: id, x: tx, y: ty, r: (L.radius ?? 30) * s.area, life: L.life ?? 2.6, maxLife: L.life ?? 2.6, dmg: L.damage, tick: L.tick ?? 0.4, tickT: 0, slow: L.slow ?? 0 });
      }
      sim.events.push({ t: "fire", weapon: id });
    } else if (kind === "aura") {
      const R = (L.radius ?? 40) * s.area;
      sim.aura.radius = R;
      sim.aura.tickT -= dt;
      if (sim.aura.tickT <= 0) {
        sim.aura.tickT = L.tick ?? 0.5;
        eachInCircle(sim, p.x, p.y, R, (e) => hurtEnemy(sim, e, L.damage, id, L.knockback ?? 0, en.x[e] - p.x, en.y[e] - p.y));
        if (L.heal) p.hp = Math.min(p.maxHp, p.hp + L.heal);
      }
    } else if (kind === "strike" && ready) {
      sim.cooldowns[id] = cd;
      const v = sim.c.stage.view, vis: number[] = [];
      for (let k = 0; k < en.listN; k++) {
        const e = en.list[k];
        if (en.flags[e] & F_ALIVE && !(en.flags[e] & F_HIDDEN) && Math.abs(en.x[e] - p.x) < v.halfWidth && Math.abs(en.y[e] - p.y) < v.halfHeight) vis.push(e);
      }
      for (let i = 0; i < n && vis.length; i++) {
        const e = vis.splice(rng.int(vis.length), 1)[0];
        if (!(en.flags[e] & F_ALIVE)) continue;
        const ex = en.x[e], ey = en.y[e];
        sim.strikes.push({ x: ex, y: ey, life: 0.25 });
        sim.events.push({ t: "zap", x: ex, y: ey });
        hurtEnemy(sim, e, L.damage, id);
        if (L.chainRadius) eachInCircle(sim, ex, ey, L.chainRadius, (o) => { if (o !== e) hurtEnemy(sim, o, L.damage * (L.chainFactor ?? 0.5), id); });
      }
    }
  }
}

export function updateShots(sim: Sim, dt: number): void {
  const p = sim.player, en = sim.en;
  for (const b of sim.shots) {
    b.px = b.x; b.py = b.y;
    b.life -= dt;
    b.age += dt;
    if (b.kind === "boom") {
      // Once age passes 45% of the remaining life (about a third of the flight) the crown steers home.
      if (b.age > b.life * 0.45) {
        const dx = p.x - b.x, dy = p.y - b.y, l = Math.hypot(dx, dy) || 1;
        b.vx += ((dx / l) * b.returnSpeed - b.vx) * dt * 4;
        b.vy += ((dy / l) * b.returnSpeed - b.vy) * dt * 4;
        if (l < 10 && b.age > 0.4) b.life = 0;
      }
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.life <= 0) continue;
    sim.grid.query(b.x, b.y, b.r + 50, (e) => {
      if (b.life <= 0 || !(en.flags[e] & F_ALIVE) || en.flags[e] & F_HIDDEN) return;
      const rr = b.r + en.r[e];
      if ((en.x[e] - b.x) ** 2 + (en.y[e] - b.y) ** 2 >= rr * rr) return;
      const uid = en.uid[e];
      if (b.kind === "boom") {
        if ((b.rehitAt.get(uid) ?? -1) > sim.t) return;
        b.rehitAt.set(uid, sim.t + b.rehit);
      } else {
        if (b.hits.includes(uid)) return;
        b.hits.push(uid);
      }
      hurtEnemy(sim, e, b.dmg, b.weapon, b.kb, b.vx, b.vy);
      if (b.kind === "bolt" && --b.pierce <= 0) b.life = 0;
    });
  }
  sim.shots = sim.shots.filter((b) => b.life > 0);

  for (const q of sim.pools) {
    q.life -= dt;
    q.tickT -= dt;
    if (q.tickT <= 0) {
      q.tickT = q.tick;
      eachInCircle(sim, q.x, q.y, q.r, (e) => {
        hurtEnemy(sim, e, q.dmg, q.weapon);
        if (q.slow) en.slowT[e] = 0.5;
      });
    }
  }
  sim.pools = sim.pools.filter((q) => q.life > 0);
  for (const s of sim.strikes) s.life -= dt;
  sim.strikes = sim.strikes.filter((s) => s.life > 0);
}
