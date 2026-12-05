// Simulation state. Pure data: no Three.js, no DOM. Runs in the browser, a Web Worker and Node.
import type { Content } from "../content/schema.ts";
import { Rng } from "./rng.ts";
import { SpatialHash } from "./spatial.ts";

export const TICK = 1 / 60;

export const F_ALIVE = 1, F_ELITE = 2, F_BOSS = 4, F_HIDDEN = 8;

/** Enemies as struct-of-arrays: the hot loop touches typed arrays only. */
export class Enemies {
  readonly cap: number;
  hi = 0;
  alive = 0;
  private free: number[] = [];
  private nextUid = 1;
  x: Float64Array; y: Float64Array; px: Float64Array; py: Float64Array;
  hp: Float64Array; maxHp: Float64Array; r: Float64Array; spd: Float64Array; dmg: Float64Array; xp: Float64Array;
  kx: Float64Array; ky: Float64Array; ph: Float64Array; flash: Float64Array; slowT: Float64Array; shootT: Float64Array;
  orbHitT: Float64Array; face: Float64Array;
  type: Uint8Array; flags: Uint8Array; uid: Int32Array;
  /** Alive indexes, refreshed each tick (feeds the spatial hash). */
  list: Int32Array;
  listN = 0;

  constructor(cap = 640) {
    this.cap = cap;
    const f = () => new Float64Array(cap);
    this.x = f(); this.y = f(); this.px = f(); this.py = f();
    this.hp = f(); this.maxHp = f(); this.r = f(); this.spd = f(); this.dmg = f(); this.xp = f();
    this.kx = f(); this.ky = f(); this.ph = f(); this.flash = f(); this.slowT = f(); this.shootT = f();
    this.orbHitT = f(); this.face = f();
    this.type = new Uint8Array(cap); this.flags = new Uint8Array(cap); this.uid = new Int32Array(cap);
    this.list = new Int32Array(cap);
  }

  add(): number {
    let i: number;
    if (this.free.length) i = this.free.pop()!;
    else if (this.hi < this.cap) i = this.hi++;
    else return -1;
    this.flags[i] = F_ALIVE;
    this.uid[i] = this.nextUid++;
    this.kx[i] = this.ky[i] = this.flash[i] = this.slowT[i] = this.orbHitT[i] = 0;
    this.face[i] = 1;
    this.alive++;
    return i;
  }

  remove(i: number): void {
    if (!(this.flags[i] & F_ALIVE)) return;
    this.flags[i] = 0;
    this.alive--;
    this.free.push(i);
  }

  refreshList(): void {
    let n = 0;
    for (let i = 0; i < this.hi; i++) if (this.flags[i] & F_ALIVE) this.list[n++] = i;
    this.listN = n;
  }
}

export interface PlayerState {
  x: number; y: number; px: number; py: number;
  hp: number; maxHp: number; inv: number; snare: number;
  face: number; moving: boolean; dirX: number; dirY: number;
}

export interface Projectile {
  weapon: string; kind: "bolt" | "boom";
  x: number; y: number; px: number; py: number; vx: number; vy: number;
  dmg: number; r: number; life: number; age: number; pierce: number; kb: number;
  hits: number[]; rehit: number; rehitAt: Map<number, number>; returnSpeed: number; ang: number;
}
export interface Pool { weapon: string; x: number; y: number; r: number; life: number; maxLife: number; dmg: number; tick: number; tickT: number; slow: number }
export interface Strike { x: number; y: number; life: number }
export interface EnemyShot {
  x: number; y: number; px: number; py: number; vx: number; vy: number; r: number; dmg: number; life: number; color: string;
  twist?: number; split?: number; splitCount?: number;
  orbit?: { ox: number; oy: number; ang: number; dang: number; rad: number; drad: number };
  src: DeathCause;
}
export interface Telegraph {
  kind: "circle" | "line"; x: number; y: number; x2: number; y2: number; r: number; w: number;
  T: number; t: number; dmg: number; color: string; slow: number; fired: boolean; post: number; src: DeathCause;
}
export type PickupKind = "xp" | "gold" | "heart" | "chest" | "magnet";
export interface Pickup { kind: PickupKind; x: number; y: number; v: number; vac: boolean; taken?: boolean }

export type CardKind = "weapon" | "passive" | "evolve" | "endless" | "gold" | "heal";
export interface Card { kind: CardKind; id: string; level: number }

export type DeathCause = "horde" | "elite" | "boss" | "shot" | "hazard";

export type SimEvent =
  | { t: "hit"; x: number; y: number; dmg: number; crit: boolean }
  | { t: "kill"; x: number; y: number; color: string; size: number; boss: boolean }
  | { t: "hurt"; dmg: number }
  | { t: "level"; level: number }
  | { t: "boss"; id: string }
  | { t: "bossDown"; id: string; x: number; y: number }
  | { t: "banner"; text: string; color: string }
  | { t: "phase"; index: number }
  | { t: "pickup"; kind: PickupKind; v: number }
  | { t: "fire"; weapon: string }
  | { t: "zap"; x: number; y: number }
  | { t: "boom"; x: number; y: number; r: number; color: string }
  | { t: "evolve"; weapon: string }
  | { t: "revive" }
  | { t: "end"; win: boolean };

export interface BossState {
  id: string; index: number; e: number; spawnedAt: number;
  phase: number; atk: number; seq: number;
  dash: number; dvx: number; dvy: number;
  hide: number; tx: number; ty: number; hideBurst: { count: number; speed: number; damage: number } | null;
  spiral: number; spiralT: number; spiralA: number; spiralArms: number; spiralInterval: number; spiralSpeed: number; spiralDamage: number;
  orbitAng: number;
}

export interface RunResult {
  win: boolean; time: number; kills: number; level: number; gold: number; bosses: number;
  cause: DeathCause | null; hero: string;
}

export interface Sim {
  c: Content;
  rng: Rng;
  seed: number;
  tick: number;
  t: number;
  hero: string;
  curse: number;
  meta: Record<string, number>;
  player: PlayerState;
  en: Enemies;
  enemyKeys: string[];
  grid: SpatialHash;
  shots: Projectile[];
  pools: Pool[];
  strikes: Strike[];
  eshots: EnemyShot[];
  tele: Telegraph[];
  pickups: Pickup[];
  orbit: { angle: number; coins: { x: number; y: number }[] };
  aura: { radius: number; tickT: number };
  cooldowns: Record<string, number>;
  weapons: Record<string, number>;
  evolved: Record<string, 1>;
  passives: Record<string, number>;
  endless: Record<string, number>;
  slots: { weapons: number; passives: number };
  stats: Stats;
  level: number;
  xp: number;
  queue: number;
  draft: { cards: Card[]; source: "level" | "chest" } | null;
  rerolls: number;
  revives: number;
  kills: number;
  gold: number;
  spawnAcc: number;
  eliteT: number;
  bossIndex: number;
  bossesDown: number;
  boss: BossState | null;
  phase: number;
  won: boolean;
  winAt: number;
  over: RunResult | null;
  lastHit: DeathCause;
  /** Debug: no player damage. Never set in telemetry or leaderboard runs. */
  godMode: boolean;
  events: SimEvent[];
  /** Analytics: what drafts showed and when things happened. Feeds telemetry and the bot simulator. */
  log: {
    offers: Record<string, number>;
    picks: Record<string, number>;
    levelAt: number[];
    bossAt: Record<string, number>;
    damageBy: Record<string, number>;
    hpLowest: number;
  };
}

export interface Stats {
  damage: number; cooldown: number; area: number; magnet: number; armor: number; moveSpeed: number;
  crit: number; greed: number; xpGain: number; maxHp: number; rerolls: number; choices: number; revives: number;
}

export interface NewRunOptions {
  hero: string;
  seed: number;
  curse?: number;
  meta?: Record<string, number>;
}

export function createSim(c: Content, o: NewRunOptions): Sim {
  if (!c.heroes[o.hero]) throw new Error(`unknown hero ${o.hero}`);
  const sim: Sim = {
    c, rng: new Rng(o.seed), seed: o.seed, tick: 0, t: 0, hero: o.hero, curse: o.curse ?? 0, meta: o.meta ?? {},
    player: { x: 0, y: 0, px: 0, py: 0, hp: 1, maxHp: 1, inv: 0, snare: 0, face: 1, moving: false, dirX: 0, dirY: 1 },
    en: new Enemies(), enemyKeys: Object.keys(c.enemies), grid: new SpatialHash(32, 12, 1024),
    shots: [], pools: [], strikes: [], eshots: [], tele: [], pickups: [],
    orbit: { angle: 0, coins: [] }, aura: { radius: 0, tickT: 0 }, cooldowns: {},
    weapons: {}, evolved: {}, passives: {}, endless: {},
    slots: { ...c.player.slots },
    stats: null as unknown as Stats,
    level: 1, xp: 0, queue: 0, draft: null, rerolls: 0, revives: 0, kills: 0, gold: 0,
    spawnAcc: 0, eliteT: c.stage.elite.firstAt, bossIndex: 0, bossesDown: 0, boss: null, phase: 0,
    won: false, winAt: 0, over: null, lastHit: "horde", godMode: false, events: [],
    log: { offers: {}, picks: {}, levelAt: [0], bossAt: {}, damageBy: {}, hpLowest: 1 },
  };
  return sim;
}
