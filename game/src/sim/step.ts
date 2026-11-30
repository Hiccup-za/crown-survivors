// The fixed 60 Hz tick. Everything that changes the run happens here, in a fixed order.
import type { Content } from "../content/schema.ts";
import { curveAt } from "../content/schema.ts";
import { maybeSpawnBoss, updateBoss } from "./bosses.ts";
import { edgePoint, endRun, hurtPlayer, spawnEnemy } from "./combat.ts";
import { openDraft } from "./draft.ts";
import { createSim, F_ALIVE, F_BOSS, F_ELITE, F_HIDDEN, type NewRunOptions, type Sim, TICK } from "./state.ts";
import { refreshStats, xpNeed } from "./stats.ts";
import { fireWeapons, updateShots } from "./weapons.ts";

export interface Input {
  /** Move direction, each axis -1..1 (length is clamped to 1). */
  mx: number;
  my: number;
}

export function newRun(c: Content, o: NewRunOptions): Sim {
  const sim = createSim(c, o);
  refreshStats(sim);
  sim.weapons[c.heroes[o.hero].startWeapon] = 1;
  sim.rerolls = Math.round(sim.stats.rerolls);
  sim.revives = Math.round(sim.stats.revives);
  return sim;
}

/** Swap content mid-run (Balance Studio live edits). New numbers apply from the next spawn/volley. */
export function swapContent(sim: Sim, c: Content): void {
  sim.c = c;
  sim.enemyKeys = Object.keys(c.enemies);
  refreshStats(sim);
}

function currentPool(sim: Sim): Record<string, number> {
  const st = sim.c.stage, ph = st.phases[sim.phase];
  if (ph?.pool) return ph.pool;
  const pool: Record<string, number> = {};
  for (const p of st.pools) if (sim.t > p.from) for (const [k, w] of Object.entries(p.add)) pool[k] = (pool[k] ?? 0) + w;
  return pool;
}

function spawnHorde(sim: Sim, dt: number): void {
  const st = sim.c.stage, rng = sim.rng;
  const rate = curveAt(st.spawnRate, sim.t) * (sim.boss ? st.bossSpawnRateMult : 1) * (1 + st.curse.spawnRate * sim.curse);
  sim.spawnAcc += rate * dt;
  const pool = currentPool(sim);
  if (!Object.keys(pool).length) return;
  while (sim.spawnAcc >= 1 && sim.en.alive < st.maxAlive) {
    sim.spawnAcc--;
    const k = rng.weighted(pool), f = sim.c.enemies[k]?.flock;
    if (f && rng.chance(f.chance)) {
      const at = edgePoint(sim);
      for (let n = 0; n < f.size; n++) spawnEnemy(sim, k, false, [at[0] + rng.range(-12, 12), at[1] + rng.range(-12, 12)]);
    } else spawnEnemy(sim, k);
  }
  sim.eliteT -= dt;
  if (sim.eliteT <= 0) {
    sim.eliteT = st.elite.interval;
    spawnEnemy(sim, rng.weighted(pool), true);
    sim.events.push({ t: "banner", text: "ELITE INCOMING!", color: "#ff8a3d" });
  }
}

function updateEnemies(sim: Sim, dt: number): void {
  const en = sim.en, p = sim.player, c = sim.c, rng = sim.rng, v = c.stage.view, pad = c.stage.despawnPad;
  const decay = Math.pow(0.02, dt);
  for (let k = 0; k < en.listN; k++) {
    const i = en.list[k];
    if (!(en.flags[i] & F_ALIVE)) continue;
    en.px[i] = en.x[i];
    en.py[i] = en.y[i];
    en.flash[i] = Math.max(0, en.flash[i] - dt);
    en.ph[i] += dt;
    if (en.flags[i] & F_BOSS) continue;
    const T = c.enemies[sim.enemyKeys[en.type[i]]];
    if (!T) continue;
    const dx = p.x - en.x[i], dy = p.y - en.y[i], l = Math.hypot(dx, dy) || 1;
    let sp = en.spd[i] * (en.slowT[i] > 0 ? 0.5 : 1);
    en.slowT[i] -= dt;
    const B = T.behavior;
    switch (B.type) {
      case "flutter": sp *= 1 + B.amount * Math.sin(en.ph[i] * B.rate); break;
      case "weave": {
        const s = Math.sin(en.ph[i] * B.rate) * B.amount;
        en.x[i] += (-dy / l) * s * sp * dt;
        en.y[i] += (dx / l) * s * sp * dt;
        break;
      }
      case "hopper": sp = en.ph[i] % B.cycle < B.rest ? 0 : sp * B.burst; break;
      case "shooter":
        if (l < B.range) {
          sp *= -B.retreat;
          en.shootT[i] -= dt;
          if (en.shootT[i] <= 0) {
            en.shootT[i] = rng.range(B.intervalMin, B.intervalMax);
            const a0 = Math.atan2(dy, dx);
            for (let s = 0; s < B.shots; s++) {
              const a = a0 + (s - (B.shots - 1) / 2) * B.spread;
              sim.eshots.push({ x: en.x[i], y: en.y[i], px: en.x[i], py: en.y[i], vx: Math.cos(a) * B.projectileSpeed, vy: Math.sin(a) * B.projectileSpeed, r: B.projectileRadius, dmg: en.dmg[i], life: B.projectileLife, color: T.color, src: "shot" });
            }
          }
        }
        break;
      case "spiral": {
        const a = Math.atan2(dy, dx) + (l < B.near ? B.nearAngle : B.farAngle);
        en.x[i] += Math.cos(a) * sp * dt - (dx / l) * sp * dt;
        en.y[i] += Math.sin(a) * sp * dt - (dy / l) * sp * dt;
        break;
      }
    }
    en.x[i] += (dx / l) * sp * dt;
    en.y[i] += (dy / l) * sp * dt;
    en.face[i] = dx >= 0 ? 1 : -1;
  }
  updateBoss(sim, dt);
  // Knockback, crowd separation, contact damage, recycle stragglers.
  for (let k = 0; k < en.listN; k++) {
    const i = en.list[k];
    if (!(en.flags[i] & F_ALIVE)) continue;
    en.x[i] += en.kx[i] * dt;
    en.y[i] += en.ky[i] * dt;
    en.kx[i] *= decay;
    en.ky[i] *= decay;
    const boss = en.flags[i] & F_BOSS;
    const T = boss ? null : c.enemies[sim.enemyKeys[en.type[i]]];
    if (!boss && !T?.phasing) {
      sim.grid.query(en.x[i], en.y[i], en.r[i] * 2, (o) => {
        if (o === i || !(en.flags[o] & F_ALIVE) || en.flags[o] & F_BOSS) return;
        const ox = en.x[i] - en.x[o], oy = en.y[i] - en.y[o], dd = ox * ox + oy * oy, rr = (en.r[i] + en.r[o]) * 0.9;
        if (dd < rr * rr && dd > 0.01) {
          const d = Math.sqrt(dd), push = (rr - d) * 0.5;
          en.x[i] += (ox / d) * push;
          en.y[i] += (oy / d) * push;
        }
      });
    }
    if (en.flags[i] & F_HIDDEN) continue;
    const dx = p.x - en.x[i], dy = p.y - en.y[i];
    if (dx * dx + dy * dy < (en.r[i] + c.player.contactPad) ** 2) hurtPlayer(sim, en.dmg[i], boss ? "boss" : en.flags[i] & F_ELITE ? "elite" : "horde");
    if (!boss && (Math.abs(dx) > v.halfWidth + pad || Math.abs(dy) > v.halfHeight + pad)) {
      const [nx, ny] = edgePoint(sim);
      en.x[i] = en.px[i] = nx;
      en.y[i] = en.py[i] = ny;
    }
  }
}

function updateEnemyShots(sim: Sim, dt: number): void {
  const p = sim.player, spawned: typeof sim.eshots = [];
  for (const b of sim.eshots) {
    b.px = b.x; b.py = b.y;
    b.life -= dt;
    if (b.orbit) {
      const o = b.orbit;
      o.ang += o.dang * dt;
      o.rad = Math.max(0, o.rad - o.drad * dt);
      b.x = o.ox + Math.cos(o.ang) * o.rad;
      b.y = o.oy + Math.sin(o.ang) * o.rad;
      if (o.rad <= 12) b.life = 0;
    } else {
      if (b.twist) {
        const cs = Math.cos(b.twist * dt), sn = Math.sin(b.twist * dt), vx = b.vx;
        b.vx = vx * cs - b.vy * sn;
        b.vy = vx * sn + b.vy * cs;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
    if (b.split !== undefined) {
      b.split -= dt;
      if (b.split <= 0) {
        b.life = 0;
        const n = b.splitCount ?? 5;
        for (let k = 0; k < n; k++) {
          const a = (k * Math.PI * 2) / n + sim.rng.next();
          spawned.push({ x: b.x, y: b.y, px: b.x, py: b.y, vx: Math.cos(a) * 130, vy: Math.sin(a) * 130, r: 4, dmg: b.dmg * 0.7, life: 2.5, color: "#b8ff6a", src: b.src });
        }
      }
    }
    if (b.life > 0 && (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < (b.r + 7) ** 2) {
      hurtPlayer(sim, b.dmg, b.src);
      b.life = 0;
    }
  }
  sim.eshots = sim.eshots.filter((b) => b.life > 0).concat(spawned);
}

function segD2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax, vy = by - ay, L = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / L));
  return (ax + vx * t - px) ** 2 + (ay + vy * t - py) ** 2;
}

function updateTelegraphs(sim: Sim, dt: number): void {
  const p = sim.player;
  for (const q of sim.tele) {
    q.t += dt;
    if (!q.fired && q.t >= q.T) {
      q.fired = true;
      const hit = q.kind === "circle" ? (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < (q.r + 6) ** 2 : segD2(p.x, p.y, q.x, q.y, q.x2, q.y2) < (q.w / 2 + 6) ** 2;
      if (hit && q.dmg > 0) {
        hurtPlayer(sim, q.dmg, q.src);
        if (q.slow) p.snare = q.slow;
      }
      sim.events.push({ t: "boom", x: q.kind === "circle" ? q.x : (q.x + q.x2) / 2, y: q.kind === "circle" ? q.y : (q.y + q.y2) / 2, r: q.kind === "circle" ? q.r : 30, color: q.color });
    }
    if (q.fired) q.post -= dt;
  }
  sim.tele = sim.tele.filter((q) => !q.fired || q.post > 0);
}

function updatePickups(sim: Sim, dt: number): void {
  const p = sim.player, c = sim.c, s = sim.stats, rng = sim.rng, D = c.player.drops;
  const mg = c.player.magnet * s.magnet, grab = c.player.pickupRadius;
  for (const q of sim.pickups) {
    const dd = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
    if (!(q.vac || dd < mg * mg)) continue;
    const l = Math.sqrt(dd) || 1, sp = q.vac ? 520 : 300;
    q.x += ((p.x - q.x) / l) * sp * dt;
    q.y += ((p.y - q.y) / l) * sp * dt;
    if (dd >= grab * grab) continue;
    q.taken = true;
    const v = q.v;
    sim.events.push({ t: "pickup", kind: q.kind, v });
    if (q.kind === "xp") {
      sim.xp += v * s.xpGain;
      while (sim.xp >= xpNeed(c, sim.level)) {
        sim.xp -= xpNeed(c, sim.level);
        sim.level++;
        sim.queue++;
        sim.log.levelAt.push(sim.t);
        sim.events.push({ t: "level", level: sim.level });
      }
    } else if (q.kind === "gold") sim.gold += v;
    else if (q.kind === "heart") p.hp = Math.min(p.maxHp, p.hp + v);
    else if (q.kind === "magnet") { for (const o of sim.pickups) if (o.kind !== "chest") o.vac = true; }
    else if (q.kind === "chest") {
      sim.gold += Math.round(D.chestGold * s.greed);
      const n = rng.chance(D.chestExtra.three) ? 3 : rng.chance(D.chestExtra.two) ? 2 : 1;
      sim.queue += n;
      sim.events.push({ t: "banner", text: `TREASURE CHEST! x${n}`, color: "#ffd23f" });
    }
  }
  sim.pickups = sim.pickups.filter((q) => !q.taken);
  // Too many gems on the floor: fold the oldest 100 XP gems into one big gem near the player.
  if (sim.pickups.length > 450) {
    const old = sim.pickups.splice(0, 100);
    const xp = old.reduce((a, q) => a + (q.kind === "xp" ? q.v : 0), 0);
    sim.pickups.push(...old.filter((q) => q.kind !== "xp"));
    if (xp) sim.pickups.push({ kind: "xp", x: p.x + rng.range(-150, 150), y: p.y + rng.range(-150, 150), v: xp, vac: false });
  }
  if (rng.chance(dt / D.magnetEvery)) sim.pickups.push({ kind: "magnet", x: p.x + rng.range(-180, 180), y: p.y + rng.range(-260, 260), v: 0, vac: false });
}

/** Advances the run by one 1/60 s tick. No-op while a draft is open or after the run ends. */
export function step(sim: Sim, input: Input): void {
  if (sim.over || sim.draft) return;
  const dt = TICK, p = sim.player, c = sim.c;
  sim.tick++;
  sim.t = sim.tick * TICK;
  p.px = p.x;
  p.py = p.y;
  let mx = input.mx, my = input.my;
  const ml = Math.hypot(mx, my);
  if (ml > 1) { mx /= ml; my /= ml; }
  const speed = c.player.moveSpeed * c.heroes[sim.hero].moveSpeed * sim.stats.moveSpeed * (p.snare > 0 ? 0.5 : 1);
  p.x += mx * speed * dt;
  p.y += my * speed * dt;
  p.moving = ml > 0.1;
  if (p.moving) { p.dirX = mx; p.dirY = my; }
  if (mx) p.face = mx > 0 ? 1 : -1;
  p.inv = Math.max(0, p.inv - dt);
  p.snare = Math.max(0, p.snare - dt);

  if (sim.won) {
    if (sim.t >= sim.winAt) endRun(sim, true);
  } else {
    maybeSpawnBoss(sim);
    spawnHorde(sim, dt);
  }
  const en = sim.en;
  en.refreshList();
  sim.grid.build(en.list, en.listN, en.x, en.y);
  fireWeapons(sim, dt);
  updateShots(sim, dt);
  en.refreshList();
  updateEnemies(sim, dt);
  en.refreshList();
  updateEnemyShots(sim, dt);
  updateTelegraphs(sim, dt);
  updatePickups(sim, dt);
  if (!sim.over && sim.queue > 0 && !sim.draft) {
    sim.queue--;
    openDraft(sim, "level");
  }
}
