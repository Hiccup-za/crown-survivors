// Bot player for headless balance sims. Movement is the Classic autopilot (flee crowds, dodge shots
// and telegraphs, drift to gems); draft picks follow a named policy so sims can compare play styles.
import { cardKey } from "./draft.ts";
import { F_ALIVE, F_BOSS, F_HIDDEN, type Card, type Sim } from "./state.ts";
import type { Input } from "./step.ts";
import { Rng } from "./rng.ts";

export type PickPolicy = "greedy" | "random" | "focus";

export interface BotOptions {
  policy: PickPolicy;
  /** For "focus": card keys ("w:bolt", "p:might") the bot always takes when offered. */
  focus?: string[];
  /** 0..1: how well the bot dodges. 1 = Classic autopilot; lower adds jitter and slower reactions. */
  skill?: number;
}

export function botInput(sim: Sim, rng: Rng, skill = 1): Input {
  const p = sim.player, en = sim.en;
  let vx = 0, vy = 0;
  for (let k = 0; k < en.listN; k++) {
    const i = en.list[k];
    if (!(en.flags[i] & F_ALIVE) || en.flags[i] & F_HIDDEN) continue;
    const dx = p.x - en.x[i], dy = p.y - en.y[i], d = dx * dx + dy * dy;
    if (d < 140 * 140) {
      const w = (en.flags[i] & F_BOSS ? 6 : 1) / Math.max(d, 25);
      vx += dx * w * 300;
      vy += dy * w * 300;
    }
  }
  for (const b of sim.eshots) {
    const dx = p.x - b.x, dy = p.y - b.y, d = dx * dx + dy * dy;
    if (d < 70 * 70) { vx += (dx / d) * 600; vy += (dy / d) * 600; }
  }
  for (const q of sim.tele) {
    if (q.fired) continue;
    if (q.kind === "circle") {
      const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1;
      if (d < q.r + 20) { vx += (dx / d) * 4; vy += (dy / d) * 4; }
    } else {
      const lx = q.x2 - q.x, ly = q.y2 - q.y, L = Math.hypot(lx, ly) || 1, nx = -ly / L, ny = lx / L;
      const sd = (p.x - q.x) * nx + (p.y - q.y) * ny;
      if (Math.abs(sd) < q.w / 2 + 24) { const sg = sd >= 0 ? 1 : -1; vx += nx * sg * 4; vy += ny * sg * 4; }
    }
  }
  let best = -1, bd = 1e12;
  sim.pickups.forEach((q, i) => {
    const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
    if (d < bd) { bd = d; best = i; }
  });
  if (best >= 0 && bd < 250 * 250) {
    const q = sim.pickups[best], l = Math.sqrt(bd) || 1;
    vx += ((q.x - p.x) / l) * 0.8;
    vy += ((q.y - p.y) / l) * 0.8;
  }
  if (skill < 1) {
    vx += (rng.next() * 2 - 1) * (1 - skill) * 1.5;
    vy += (rng.next() * 2 - 1) * (1 - skill) * 1.5;
  }
  const l = Math.hypot(vx, vy);
  return l > 0.05 ? { mx: vx / l, my: vy / l } : { mx: 0, my: 0 };
}

const greedyRank = (sim: Sim, c: Card): number => {
  switch (c.kind) {
    case "evolve": return 100;
    case "weapon": return sim.weapons[c.id] ? 60 + c.level : 40;
    case "passive": {
      // Passives that unlock an evolution for an owned weapon first.
      const evolves = Object.keys(sim.weapons).some((w) => sim.c.weapons[w]?.evolvesWith === c.id);
      return (evolves ? 55 : 30) + c.level;
    }
    case "heal": return sim.player.hp / sim.player.maxHp < 0.5 ? 70 : 5;
    case "endless": return 20;
    case "gold": return 10;
  }
};

export function botPick(sim: Sim, rng: Rng, o: BotOptions): number {
  const cards = sim.draft?.cards ?? [];
  if (!cards.length) return -1;
  if (o.policy === "random") return rng.int(cards.length);
  if (o.policy === "focus" && o.focus?.length) {
    const i = cards.findIndex((c) => o.focus!.includes(cardKey(c)));
    if (i >= 0) return i;
  }
  let bi = 0, bs = -1;
  cards.forEach((c, i) => {
    const s = greedyRank(sim, c) + rng.next();
    if (s > bs) { bs = s; bi = i; }
  });
  return bi;
}
