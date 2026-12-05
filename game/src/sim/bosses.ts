// Bosses: timed arrivals, HP-threshold phases and a cycle of telegraphed attacks from content/bosses.json.
import type { BossAttack } from "../content/schema.ts";
import { spawnEnemy, telegraph } from "./combat.ts";
import { F_ALIVE, F_BOSS, F_HIDDEN, type EnemyShot, type Sim } from "./state.ts";

export function maybeSpawnBoss(sim: Sim): void {
  if (sim.boss || sim.won) return;
  const keys = Object.keys(sim.c.bosses);
  const id = keys[sim.bossIndex];
  if (!id) return;
  const B = sim.c.bosses[id];
  if (sim.t < B.spawnAt) return;
  const en = sim.en, p = sim.player, a = sim.rng.angle();
  const i = en.add();
  if (i < 0) return;
  en.x[i] = en.px[i] = p.x + Math.cos(a) * 220;
  en.y[i] = en.py[i] = p.y + Math.sin(a) * 220;
  en.hp[i] = en.maxHp[i] = B.hp * (1 + sim.c.stage.curse.bossHp * sim.curse);
  en.r[i] = B.radius;
  en.spd[i] = B.speed;
  en.dmg[i] = B.contactDamage;
  en.xp[i] = B.xp;
  en.type[i] = 0;
  en.flags[i] |= F_BOSS;
  sim.bossIndex++;
  sim.boss = {
    id, index: sim.bossIndex - 1, e: i, spawnedAt: sim.t, phase: 0, atk: 3, seq: 0, dash: 0, dvx: 0, dvy: 0,
    hide: 0, tx: 0, ty: 0, hideBurst: null, spiral: 0, spiralT: 0, spiralA: 0, spiralArms: 2, spiralInterval: 0.09, spiralSpeed: 85, spiralDamage: 12,
    orbitAng: a,
  };
  sim.events.push({ t: "boss", id }, { t: "banner", text: `${B.name.toUpperCase()} APPROACHES!`, color: "#ff8a3d" });
}

function shot(sim: Sim, x: number, y: number, a: number, speed: number, o: Partial<EnemyShot> & { dmg: number; r?: number; life?: number }): void {
  sim.eshots.push({
    x, y, px: x, py: y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r: o.r ?? 5, life: o.life ?? 5,
    color: o.color ?? sim.c.bosses[sim.boss!.id].color, src: "boss", ...o,
  });
}

function burst(sim: Sim, x: number, y: number, count: number, speed: number, dmg: number): void {
  const o = sim.rng.next();
  for (let i = 0; i < count; i++) shot(sim, x, y, o + (i * Math.PI * 2) / count, speed, { dmg });
  sim.events.push({ t: "boom", x, y, r: 60, color: sim.c.bosses[sim.boss!.id].color });
}

export function updateBoss(sim: Sim, dt: number): void {
  const b = sim.boss;
  if (!b) return;
  const en = sim.en, i = b.e, p = sim.player, B = sim.c.bosses[b.id], rng = sim.rng;
  if (!(en.flags[i] & F_ALIVE)) return;
  // Phase from HP share.
  const share = en.hp[i] / en.maxHp[i];
  let ph = B.phases.findIndex((q) => share > q.hpAbove);
  if (ph < 0) ph = B.phases.length - 1;
  if (ph !== b.phase) {
    b.phase = ph;
    b.seq = 0;
    b.spiral = 0;
    const bn = B.phases[ph].banner;
    if (bn) sim.events.push({ t: "banner", text: bn, color: B.color });
    burst(sim, en.x[i], en.y[i], 10, 110, 12);
  }
  const P = B.phases[ph];
  const dx = p.x - en.x[i], dy = p.y - en.y[i], l = Math.hypot(dx, dy) || 1;

  // Hidden (burrow / blink): reappear at the telegraphed spot with a burst.
  if (b.hide > 0) {
    b.hide -= dt;
    if (b.hide <= 0) {
      en.x[i] = en.px[i] = b.tx;
      en.y[i] = en.py[i] = b.ty;
      en.flags[i] &= ~F_HIDDEN;
      if (b.hideBurst) burst(sim, b.tx, b.ty, b.hideBurst.count, b.hideBurst.speed, b.hideBurst.damage);
    }
    return;
  }
  if (b.dash > 0) {
    b.dash -= dt;
    en.x[i] += b.dvx * dt;
    en.y[i] += b.dvy * dt;
    return;
  }
  // Burrow when the player runs far away.
  if (B.burrow && l > B.burrow.farDistance && b.atk > 0.5) {
    const a = rng.angle(), bw = B.burrow;
    b.tx = p.x + Math.cos(a) * bw.nearDistance;
    b.ty = p.y + Math.sin(a) * bw.nearDistance;
    b.hide = bw.tell;
    b.hideBurst = { count: bw.burstCount, speed: bw.burstSpeed, damage: bw.burstDamage };
    en.flags[i] |= F_HIDDEN;
    telegraph(sim, { kind: "circle", x: b.tx, y: b.ty, x2: 0, y2: 0, r: bw.radius, w: 0, T: bw.tell, dmg: bw.damage, color: "#8a5a2a", src: "boss" });
    return;
  }
  // Movement.
  let enr = 1;
  for (const e of B.enrage ?? []) if (sim.t - b.spawnedAt > e.after) enr = e.speedMult;
  if (B.movement === "orbit" && B.orbit) {
    const rage = ph === B.phases.length - 1 && B.phases.length > 1;
    const want = rage ? B.orbit.distanceRage : B.orbit.distance;
    b.orbitAng = Math.atan2(-dy, -dx) + dt * (rage ? B.orbit.spinRage : B.orbit.spin);
    const tx = p.x + Math.cos(b.orbitAng) * want, ty = p.y + Math.sin(b.orbitAng) * want;
    const mx = tx - en.x[i], my = ty - en.y[i], ml = Math.hypot(mx, my) || 1;
    const v = Math.min(ml / dt, en.spd[i] * P.speedMult);
    en.x[i] += (mx / ml) * v * dt;
    en.y[i] += (my / ml) * v * dt;
  } else {
    const sp = en.spd[i] * P.speedMult * enr;
    en.x[i] += (dx / l) * sp * dt;
    en.y[i] += (dy / l) * sp * dt;
  }
  en.face[i] = dx >= 0 ? 1 : -1;
  // Spiral in progress.
  if (b.spiral > 0) {
    b.spiral -= dt;
    b.spiralT -= dt;
    if (b.spiralT <= 0) {
      b.spiralT = b.spiralInterval;
      b.spiralA += 0.32;
      for (let k = 0; k < b.spiralArms; k++) shot(sim, en.x[i], en.y[i], b.spiralA + (k * Math.PI * 2) / b.spiralArms, b.spiralSpeed, { dmg: b.spiralDamage });
    }
  }
  b.atk -= dt;
  if (b.atk > 0) return;
  const a = P.attacks[b.seq++ % P.attacks.length];
  b.atk = P.cooldown;
  attack(sim, a, dx, dy, l);
}

function attack(sim: Sim, a: BossAttack, dx: number, dy: number, l: number): void {
  const b = sim.boss!, en = sim.en, i = b.e, p = sim.player, rng = sim.rng, B = sim.c.bosses[b.id];
  const bx = en.x[i], by = en.y[i], aim = Math.atan2(dy, dx);
  switch (a.type) {
    case "summon":
      for (let k = 0; k < a.count; k++) spawnEnemy(sim, a.enemy, false, [bx + rng.range(-30, 30), by + rng.range(-30, 30)]);
      sim.events.push({ t: "boom", x: bx, y: by, r: 50, color: B.color });
      break;
    case "dash":
      b.dash = a.duration;
      b.dvx = (dx / l) * a.speed;
      b.dvy = (dy / l) * a.speed;
      if (a.summon) for (let k = 0; k < (a.count ?? 0); k++) spawnEnemy(sim, a.summon, false, [bx, by]);
      break;
    case "ring": {
      const o = rng.next();
      for (let k = 0; k < a.count; k++) shot(sim, bx, by, o + (k * Math.PI * 2) / a.count, a.speed, { dmg: a.damage, r: a.radius, life: a.life });
      sim.events.push({ t: "boom", x: bx, y: by, r: 70, color: B.color });
      break;
    }
    case "spiral":
      b.spiral = a.duration;
      b.spiralArms = a.arms;
      b.spiralInterval = a.interval;
      b.spiralSpeed = a.speed;
      b.spiralDamage = a.damage;
      break;
    case "snare":
      for (let k = 0; k < a.count; k++) {
        const ang = rng.angle(), d = k ? rng.range(a.spreadMin, a.spreadMax) : 0;
        telegraph(sim, { kind: "circle", x: p.x + Math.cos(ang) * d, y: p.y + Math.sin(ang) * d, x2: 0, y2: 0, r: a.radius, w: 0, T: a.tell, dmg: a.damage, color: "#e85a9a", src: "boss" });
      }
      if (a.summon) for (let k = 0; k < (a.summonCount ?? 0); k++) spawnEnemy(sim, a.summon, false, [bx + rng.range(-40, 40), by + rng.range(-40, 40)]);
      break;
    case "lash":
      for (let k = 0; k < a.count; k++) {
        const ang = aim + (k - (a.count - 1) / 2) * a.spread;
        telegraph(sim, { kind: "line", x: bx, y: by, x2: bx + Math.cos(ang) * a.length, y2: by + Math.sin(ang) * a.length, r: 0, w: a.width, T: a.tell, dmg: a.damage, color: "#7dff6a", src: "boss" });
      }
      break;
    case "pods":
      for (let k = 0; k < a.count; k++) shot(sim, bx, by, (k * Math.PI * 2) / a.count + rng.next() * 0.3, a.speed, { dmg: a.damage, r: 8, life: 3, split: a.split, splitCount: a.splitCount, color: "#5ac83a" });
      break;
    case "grid": {
      const v = sim.c.stage.view, vert = (b.seq & 1) === 0, o = rng.range(-30, 30), half = (a.lines - 1) / 2;
      for (let k = 0; k < a.lines; k++) {
        const off = (k - half) * a.gap + o, T = a.tell + Math.abs(k - half) * a.stagger;
        if (vert) telegraph(sim, { kind: "line", x: p.x + off, y: p.y - v.halfHeight - 20, x2: p.x + off, y2: p.y + v.halfHeight + 20, r: 0, w: a.width, T, dmg: a.damage, color: "#ff9a1a", src: "boss" });
        else telegraph(sim, { kind: "line", x: p.x - v.halfWidth - 20, y: p.y + off, x2: p.x + v.halfWidth + 20, y2: p.y + off, r: 0, w: a.width, T, dmg: a.damage, color: "#ff9a1a", src: "boss" });
      }
      break;
    }
    case "fan":
      for (let k = 0; k < a.count; k++) shot(sim, bx, by, aim + (k - (a.count - 1) / 2) * a.spread, a.speed, { dmg: a.damage, r: 4.5, life: a.life, twist: (k % 2 ? 1 : -1) * a.twist, color: "#ffffff" });
      break;
    case "blink": {
      const ang = Math.atan2(p.y - by, p.x - bx) + Math.PI + rng.range(-0.6, 0.6);
      b.tx = p.x + Math.cos(ang) * a.distance;
      b.ty = p.y + Math.sin(ang) * a.distance;
      b.hide = a.tell;
      b.hideBurst = { count: a.burstCount, speed: a.burstSpeed, damage: a.burstDamage };
      en.flags[i] |= F_HIDDEN;
      telegraph(sim, { kind: "circle", x: b.tx, y: b.ty, x2: 0, y2: 0, r: a.radius, w: 0, T: a.tell, dmg: a.damage, color: "#9fd3ff", src: "boss" });
      break;
    }
    case "eye": {
      const gap = rng.int(a.count), dir = rng.chance(0.5) ? 1 : -1;
      telegraph(sim, { kind: "circle", x: p.x, y: p.y, x2: 0, y2: 0, r: a.radius - 10, w: 0, T: 0.7, dmg: 0, color: "#9fd3ff", src: "boss" });
      for (let k = 0; k < a.count; k++) {
        const dist = Math.min(Math.abs(k - gap), a.count - Math.abs(k - gap));
        if (dist <= a.gap) continue;
        sim.eshots.push({
          x: p.x, y: p.y, px: p.x, py: p.y, vx: 0, vy: 0, r: 6, dmg: a.damage, life: 7, color: "#9fd3ff", src: "boss",
          orbit: { ox: p.x, oy: p.y, ang: (k * Math.PI * 2) / a.count, dang: a.spin * dir, rad: a.radius, drad: a.shrink },
        });
      }
      b.atk += 2;
      break;
    }
  }
}

/** Removes the boss flag bookkeeping when the boss entity is gone for any reason. */
export function bossAlive(sim: Sim): boolean {
  return !!sim.boss && !!(sim.en.flags[sim.boss.e] & F_ALIVE) && !!(sim.en.flags[sim.boss.e] & F_BOSS);
}
