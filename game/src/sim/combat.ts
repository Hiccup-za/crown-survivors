// Shared combat helpers: spawning, damage, kills, drops, player damage.
import { curveAt } from "../content/schema.ts";
import { type DeathCause, F_ALIVE, F_BOSS, F_ELITE, F_HIDDEN, type Sim, type Telegraph } from "./state.ts";

/** A point just outside the fixed logical view around the player. */
export function edgePoint(sim: Sim, pad = sim.c.stage.spawnRadiusPad): [number, number] {
  const v = sim.c.stage.view, p = sim.player, rng = sim.rng;
  const w = v.halfWidth + pad, h = v.halfHeight + pad;
  const per = 4 * (w + h);
  let d = rng.next() * per;
  if (d < 2 * w) return [p.x - w + d, p.y - h];
  d -= 2 * w;
  if (d < 2 * h) return [p.x + w, p.y - h + d];
  d -= 2 * h;
  if (d < 2 * w) return [p.x + w - d, p.y + h];
  d -= 2 * w;
  return [p.x - w, p.y + h - d];
}

export function spawnEnemy(sim: Sim, key: string, elite = false, at?: [number, number]): number {
  const T = sim.c.enemies[key];
  if (!T) return -1;
  const en = sim.en, st = sim.c.stage, sc = st.enemyScaling, cu = sim.curse;
  const i = en.add();
  if (i < 0) return -1;
  const [x, y] = at ?? edgePoint(sim);
  const E = st.elite;
  en.x[i] = en.px[i] = x;
  en.y[i] = en.py[i] = y;
  en.type[i] = sim.enemyKeys.indexOf(key);
  const hm = curveAt(sc.hp, sim.t) * (1 + st.curse.enemyHp * cu);
  en.hp[i] = en.maxHp[i] = T.hp * hm * (elite ? E.hpMult : 1);
  en.r[i] = T.radius * (elite ? E.radiusMult : 1);
  en.spd[i] = T.speed * curveAt(sc.speed, sim.t) * (1 + st.curse.enemySpeed * cu) * (elite ? E.speedMult : 1);
  en.dmg[i] = T.damage * curveAt(sc.damage, sim.t) * (elite ? E.damageMult : 1);
  en.xp[i] = T.xp * (elite ? E.xpMult : 1);
  en.ph[i] = sim.rng.next() * 6;
  en.shootT[i] = sim.rng.range(2, 4);
  if (elite) en.flags[i] |= F_ELITE;
  return i;
}

export function nearestEnemy(sim: Sim, x: number, y: number, maxD: number): number {
  const en = sim.en;
  let best = -1, bd = maxD * maxD;
  for (let k = 0; k < en.listN; k++) {
    const i = en.list[k];
    if (!(en.flags[i] & F_ALIVE) || en.flags[i] & F_HIDDEN) continue;
    const d = (en.x[i] - x) ** 2 + (en.y[i] - y) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

export function hurtEnemy(sim: Sim, i: number, base: number, weapon: string, kb = 0, ax = 0, ay = 0): void {
  const en = sim.en;
  if (!(en.flags[i] & F_ALIVE) || en.flags[i] & F_HIDDEN) return;
  const s = sim.stats, P = sim.c.player, rng = sim.rng;
  const crit = rng.chance(s.crit);
  const dmg = base * s.damage * (crit ? P.critMult : 1) * (1 + P.damageVariance * (rng.next() * 2 - 1));
  en.hp[i] -= dmg;
  en.flash[i] = 0.1;
  sim.log.damageBy[weapon] = (sim.log.damageBy[weapon] ?? 0) + dmg;
  if (kb && !(en.flags[i] & F_BOSS)) {
    const l = Math.hypot(ax, ay) || 1;
    en.kx[i] += (ax / l) * kb;
    en.ky[i] += (ay / l) * kb;
  }
  sim.events.push({ t: "hit", x: en.x[i], y: en.y[i], dmg, crit });
  if (en.hp[i] <= 0) killEnemy(sim, i);
}

export function killEnemy(sim: Sim, i: number): void {
  const en = sim.en, c = sim.c, D = c.player.drops, s = sim.stats, rng = sim.rng;
  const x = en.x[i], y = en.y[i], elite = !!(en.flags[i] & F_ELITE), boss = !!(en.flags[i] & F_BOSS);
  const key = sim.enemyKeys[en.type[i]];
  sim.kills++;
  const color = boss && sim.boss ? c.bosses[sim.boss.id].color : c.enemies[key]?.color ?? "#ffffff";
  sim.events.push({ t: "kill", x, y, color, size: en.r[i], boss });
  sim.pickups.push({ kind: "xp", x, y, v: en.xp[i], vac: false });
  if (elite || rng.chance(D.goldChance * s.greed))
    sim.pickups.push({ kind: "gold", x: x + rng.range(-6, 6), y: y + rng.range(-6, 6), v: elite ? Math.round(D.eliteGold * s.greed) : Math.max(1, Math.round(s.greed)), vac: false });
  if (elite || rng.chance(D.heartChance)) sim.pickups.push({ kind: "heart", x: x + 5, y, v: D.heartHeal, vac: false });
  if (elite) sim.pickups.push({ kind: "chest", x: x - 5, y, v: 0, vac: false });
  en.remove(i);
  if (boss && sim.boss) bossDown(sim, x, y);
}

function bossDown(sim: Sim, x: number, y: number): void {
  const b = sim.boss!, def = sim.c.bosses[b.id], D = sim.c.player.drops, rng = sim.rng;
  sim.boss = null;
  sim.bossesDown++;
  sim.log.bossAt[b.id] = sim.t;
  sim.events.push({ t: "bossDown", id: b.id, x, y });
  const coins = 20, each = Math.max(1, Math.round((D.bossGold * sim.stats.greed) / coins));
  for (let k = 0; k < coins; k++) sim.pickups.push({ kind: "gold", x: x + rng.range(-30, 30), y: y + rng.range(-30, 30), v: each, vac: false });
  sim.tele = [];
  sim.eshots = [];
  if (def.final) {
    sim.won = true;
    sim.winAt = sim.t + 1.8;
    for (let k = 0; k < sim.en.listN; k++) {
      const i = sim.en.list[k];
      if (sim.en.flags[i] & F_ALIVE && !(sim.en.flags[i] & F_BOSS)) sim.en.remove(i);
    }
    return;
  }
  sim.pickups.push({ kind: "chest", x, y, v: 0, vac: false });
  if (def.grantsSlots) {
    sim.slots.weapons += def.grantsSlots;
    sim.slots.passives += def.grantsSlots;
    sim.events.push({ t: "banner", text: `CROWN OF THE WILDS! +${def.grantsSlots} SLOTS`, color: "#7dff6a" });
  }
  sim.phase = Math.min(sim.c.stage.phases.length - 1, sim.phase + 1);
  sim.events.push({ t: "phase", index: sim.phase });
  if (def.nextPhaseBanner) sim.events.push({ t: "banner", text: def.nextPhaseBanner, color: "#fff3c4" });
  if (def.healOnKill) sim.player.hp = Math.min(sim.player.maxHp, sim.player.hp + sim.player.maxHp * def.healOnKill);
}

export function hurtPlayer(sim: Sim, dmg: number, cause: DeathCause): void {
  const p = sim.player;
  if (p.inv > 0 || sim.won || sim.over || sim.godMode) return;
  const d = Math.max(1, dmg - sim.stats.armor);
  p.hp -= d;
  p.inv = sim.c.player.invulnerable;
  sim.lastHit = cause;
  sim.events.push({ t: "hurt", dmg: d });
  sim.log.hpLowest = Math.min(sim.log.hpLowest, Math.max(0, p.hp) / p.maxHp);
  if (p.hp > 0) return;
  if (sim.revives > 0) {
    const R = sim.c.player.revive;
    sim.revives--;
    p.hp = p.maxHp * R.hp;
    p.inv = R.invulnerable;
    sim.events.push({ t: "revive" }, { t: "banner", text: "REVIVED!", color: "#9fd3ff" });
    const en = sim.en;
    for (let k = 0; k < en.listN; k++) {
      const i = en.list[k];
      if (en.flags[i] & F_ALIVE && !(en.flags[i] & F_BOSS) && (en.x[i] - p.x) ** 2 + (en.y[i] - p.y) ** 2 < R.clearRadius ** 2) killEnemy(sim, i);
    }
    return;
  }
  p.hp = 0;
  endRun(sim, false);
}

export function endRun(sim: Sim, win: boolean): void {
  if (sim.over) return;
  const D = sim.c.player.drops;
  const gold = Math.round(sim.gold + sim.kills / D.goldPerKills + (win ? sim.c.stage.winGold * (1 + sim.curse * 0.5) : 0));
  sim.over = { win, time: sim.t, kills: sim.kills, level: sim.level, gold, bosses: sim.bossesDown, cause: win ? null : sim.lastHit, hero: sim.hero };
  sim.events.push({ t: "end", win });
}

export function telegraph(sim: Sim, o: Omit<Telegraph, "t" | "fired" | "post" | "slow" | "src"> & { slow?: number; src?: DeathCause }): void {
  sim.tele.push({ slow: 0, src: "hazard", ...o, t: 0, fired: false, post: 0.25 });
}
