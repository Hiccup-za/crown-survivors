// Content schemas: every number the game reads is defined, typed and validated here.
// The JSON files in game/content are the source of truth; Balance Studio edits them and the
// live remote-config patch (api /api/balance) is merged over them before validation.
import { z } from "zod";

const num = (desc: string, unit?: string) => z.number().describe(unit ? `${desc} (${unit})` : desc);
const pos = (desc: string, unit?: string) => z.number().min(0).describe(unit ? `${desc} (${unit})` : desc);
const id = z.string().regex(/^[a-z0-9-]{1,32}$/, "ids are lowercase letters, digits and dashes");
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "colours are #rrggbb");

export const STATS = [
  "damage", "cooldown", "area", "magnet", "armor", "moveSpeed", "crit", "greed", "xpGain", "maxHp", "rerolls", "choices", "revives",
] as const;
export type StatKey = (typeof STATS)[number];

export const Effect = z.object({
  stat: z.enum(STATS),
  op: z.enum(["add", "mul"]).describe("add: summed per level. mul: multiplied once per level"),
  value: z.number(),
});
export type Effect = z.infer<typeof Effect>;

/** a + b·min + c·min², optionally capped. Time is run time in minutes. */
export const Curve = z.object({
  base: num("value at 0:00"),
  perMin: num("added per minute"),
  perMin2: num("added per minute squared"),
  max: z.number().optional().describe("cap"),
});
export type Curve = z.infer<typeof Curve>;

export const Hero = z.object({
  name: z.string().min(1),
  desc: z.string(),
  color, accent: color,
  startWeapon: id,
  maxHp: pos("max HP", "hp"),
  moveSpeed: pos("move speed multiplier", "×"),
  price: pos("shop price", "gold"),
  perk: z.string(),
  effects: z.array(Effect),
});

export const WeaponKind = z.enum(["projectile", "orbit", "pool", "aura", "boomerang", "strike"]);
export const WeaponLevel = z.object({
  damage: pos("damage per hit", "hp"),
  cooldown: pos("seconds between volleys", "s").optional(),
  count: z.number().int().min(0).optional().describe("projectiles, coins, pools or strikes"),
  pierce: z.number().int().min(1).optional().describe("enemies hit before vanishing"),
  speed: pos("projectile speed", "u/s").optional(),
  radius: pos("hit radius", "u").optional(),
  range: pos("targeting range", "u").optional(),
  life: pos("lifetime", "s").optional(),
  spread: pos("angle between projectiles", "rad").optional(),
  knockback: pos("knockback", "u/s").optional(),
  orbitRadius: pos("orbit radius", "u").optional(),
  spin: pos("orbit spin", "rad/s").optional(),
  rehit: pos("same-enemy re-hit delay", "s").optional(),
  tick: pos("damage tick", "s").optional(),
  scatter: pos("random offset when no target", "u").optional(),
  slow: pos("slow applied (0..1)").optional(),
  heal: pos("heal per tick", "hp").optional(),
  chainRadius: pos("chain radius", "u").optional(),
  chainFactor: pos("chain damage share").optional(),
  returnSpeed: pos("return pull", "u/s").optional(),
});
export type WeaponLevel = z.infer<typeof WeaponLevel>;

export const Weapon = z.object({
  name: z.string().min(1),
  desc: z.string(),
  kind: WeaponKind,
  color,
  evolvesWith: id.describe("passive needed (any level) with this weapon at max level"),
  evolvedName: z.string(),
  upgradeNotes: z.array(z.string()).optional(),
  levels: z.array(WeaponLevel).min(1).max(8),
  evolved: WeaponLevel,
});
export type Weapon = z.infer<typeof Weapon>;

export const Passive = z.object({
  name: z.string().min(1), desc: z.string(), color,
  maxLevel: z.number().int().min(1).max(10),
  effects: z.array(Effect).min(1),
  healOnPick: pos("heal when picked", "hp").optional(),
});

export const Behavior = z.discriminatedUnion("type", [
  z.object({ type: z.literal("chase") }),
  z.object({ type: z.literal("flutter"), amount: z.number(), rate: z.number() }),
  z.object({ type: z.literal("weave"), amount: z.number(), rate: z.number() }),
  z.object({ type: z.literal("hopper"), cycle: z.number().positive(), rest: z.number().min(0), burst: z.number() }),
  z.object({ type: z.literal("spiral"), near: z.number(), nearAngle: z.number(), farAngle: z.number() }),
  z.object({
    type: z.literal("shooter"), range: z.number(), retreat: z.number(), intervalMin: z.number().positive(), intervalMax: z.number().positive(),
    shots: z.number().int().min(1), spread: z.number(), projectileSpeed: z.number(), projectileRadius: z.number(), projectileLife: z.number(),
  }),
]);
export type Behavior = z.infer<typeof Behavior>;

export const SHAPES = ["blob", "bat", "skel", "ghost", "imp", "vine", "frog", "wisp", "harpy"] as const;
export const Enemy = z.object({
  name: z.string().min(1),
  hp: pos("base HP at 0:00", "hp"),
  speed: pos("move speed", "u/s"),
  radius: pos("body radius", "u"),
  damage: pos("contact damage", "hp"),
  xp: pos("XP dropped", "xp"),
  color, shape: z.enum(SHAPES),
  behavior: Behavior,
  flock: z.object({ chance: z.number().min(0).max(1), size: z.number().int().min(2) }).optional(),
  phasing: z.boolean().optional().describe("ignores crowd separation"),
});
export type Enemy = z.infer<typeof Enemy>;

const atk = <L extends string, T extends z.ZodRawShape>(type: L, shape: T) => z.object({ type: z.literal(type), ...shape });
export const BossAttack = z.discriminatedUnion("type", [
  atk("summon", { enemy: id, count: z.number().int().min(1) }),
  atk("dash", { speed: z.number(), duration: z.number(), summon: id.optional(), count: z.number().int().optional() }),
  atk("ring", { count: z.number().int(), speed: z.number(), damage: z.number(), radius: z.number(), life: z.number() }),
  atk("spiral", { duration: z.number(), arms: z.number().int(), interval: z.number().positive(), speed: z.number(), damage: z.number() }),
  atk("snare", {
    count: z.number().int(), radius: z.number(), tell: z.number(), damage: z.number(), spreadMin: z.number(), spreadMax: z.number(),
    summon: id.optional(), summonCount: z.number().int().optional(),
  }),
  atk("lash", { count: z.number().int(), spread: z.number(), length: z.number(), width: z.number(), tell: z.number(), damage: z.number() }),
  atk("pods", { count: z.number().int(), speed: z.number(), damage: z.number(), split: z.number(), splitCount: z.number().int() }),
  atk("grid", { lines: z.number().int(), gap: z.number(), width: z.number(), tell: z.number(), stagger: z.number(), damage: z.number() }),
  atk("fan", { count: z.number().int(), spread: z.number(), speed: z.number(), damage: z.number(), life: z.number(), twist: z.number() }),
  atk("blink", {
    distance: z.number(), tell: z.number(), radius: z.number(), damage: z.number(),
    burstCount: z.number().int(), burstSpeed: z.number(), burstDamage: z.number(),
  }),
  atk("eye", { count: z.number().int(), gap: z.number().int(), radius: z.number(), shrink: z.number(), spin: z.number(), damage: z.number() }),
]);
export type BossAttack = z.infer<typeof BossAttack>;

export const Boss = z.object({
  name: z.string().min(1),
  spawnAt: pos("arrives at", "s"),
  hp: pos("HP", "hp"),
  radius: pos("radius", "u"),
  speed: pos("speed", "u/s"),
  contactDamage: pos("contact damage", "hp"),
  xp: pos("XP", "xp"),
  color, shape: z.enum(SHAPES),
  movement: z.enum(["chase", "orbit"]),
  orbit: z.object({ distance: z.number(), distanceRage: z.number(), spin: z.number(), spinRage: z.number() }).optional(),
  enrage: z.array(z.object({ after: z.number(), speedMult: z.number() })).optional(),
  burrow: z.object({
    farDistance: z.number(), nearDistance: z.number(), tell: z.number(), radius: z.number(), damage: z.number(),
    burstCount: z.number().int(), burstSpeed: z.number(), burstDamage: z.number(),
  }).optional(),
  phases: z.array(z.object({
    hpAbove: z.number().min(0).max(1).describe("phase holds while HP share is above this"),
    cooldown: pos("seconds between attacks", "s"),
    speedMult: pos("move speed multiplier", "×"),
    banner: z.string().optional(),
    attacks: z.array(BossAttack).min(1),
  })).min(1),
  grantsSlots: z.number().int().min(0).optional(),
  healOnKill: z.number().min(0).max(1).optional(),
  nextPhaseBanner: z.string().optional(),
  final: z.boolean().optional(),
});
export type Boss = z.infer<typeof Boss>;

export const Stage = z.object({
  name: z.string(),
  maxAlive: z.number().int().min(1).max(2000),
  spawnRadiusPad: z.number(),
  despawnPad: z.number(),
  view: z.object({ halfWidth: z.number().positive(), halfHeight: z.number().positive() }),
  spawnRate: Curve.describe("enemies per second"),
  bossSpawnRateMult: z.number().min(0),
  enemyScaling: z.object({ hp: Curve, speed: Curve, damage: Curve }),
  curse: z.object({ enemyHp: z.number(), enemySpeed: z.number(), spawnRate: z.number(), bossHp: z.number(), greed: z.number() }),
  elite: z.object({
    firstAt: z.number(), interval: z.number().positive(), hpMult: z.number(), radiusMult: z.number(),
    speedMult: z.number(), damageMult: z.number(), xpMult: z.number(),
  }),
  pools: z.array(z.object({ from: z.number(), add: z.record(id, z.number().min(0)) })).min(1),
  phases: z.array(z.object({
    name: z.string(), ground: color, ground2: color, prop: color, fog: color,
    pool: z.record(id, z.number().min(0)).optional(),
  })).min(1),
  winGold: z.number(),
});
export type Stage = z.infer<typeof Stage>;

export const Player = z.object({
  moveSpeed: pos("base move speed", "u/s"),
  magnet: pos("base pickup magnet", "u"),
  pickupRadius: pos("collect radius", "u"),
  crit: z.number().min(0).max(1),
  critMult: z.number().min(1),
  invulnerable: pos("i-frames after a hit", "s"),
  contactPad: z.number(),
  damageVariance: z.number().min(0).max(1),
  statLimits: z.partialRecord(z.enum(STATS), z.object({ min: z.number().optional(), max: z.number().optional() })),
  xpCurve: z.object({ base: z.number(), perLevel: z.number(), steps: z.array(z.object({ after: z.number().int(), add: z.number() })) }),
  slots: z.object({ weapons: z.number().int().min(1), passives: z.number().int().min(1) }),
  draft: z.object({
    choices: z.number().int().min(1).max(6),
    weights: z.object({ weaponUpgrade: z.number(), newWeapon: z.number(), passiveUpgrade: z.number(), newPassive: z.number() }),
    bonusChance: z.number().min(0).max(1),
    coinSackGold: z.number(), feastHeal: z.number(), coinSackWeight: z.number(),
    feastWeight: z.object({ below30: z.number(), below60: z.number(), otherwise: z.number() }),
  }),
  drops: z.object({
    goldChance: z.number(), heartChance: z.number(), heartHeal: z.number(), magnetEvery: z.number(),
    eliteGold: z.number(), bossGold: z.number(), chestGold: z.number(),
    chestExtra: z.object({ three: z.number(), two: z.number() }), goldPerKills: z.number(),
  }),
  revive: z.object({ hp: z.number(), invulnerable: z.number(), clearRadius: z.number() }),
});

export const Endless = z.object({
  name: z.string(), desc: z.string(), icon: z.string(), softCap: z.number().int().min(0),
  effects: z.array(Effect).min(1), healOnPick: z.number().optional(),
});
export const Meta = z.object({
  name: z.string(), desc: z.string(), cost: z.number().min(0), maxLevel: z.number().int().min(1), effects: z.array(Effect).min(1),
});

export const ContentSchema = z.object({
  heroes: z.record(id, Hero),
  weapons: z.record(id, Weapon),
  passives: z.record(id, Passive),
  enemies: z.record(id, Enemy),
  bosses: z.record(id, Boss),
  stage: Stage,
  player: Player,
  endless: z.record(id, Endless),
  meta: z.record(id, Meta),
}).superRefine((c, ctx) => {
  const bad = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
  for (const [k, h] of Object.entries(c.heroes)) if (!c.weapons[h.startWeapon]) bad(["heroes", k, "startWeapon"], `no weapon "${h.startWeapon}"`);
  for (const [k, w] of Object.entries(c.weapons)) if (!c.passives[w.evolvesWith]) bad(["weapons", k, "evolvesWith"], `no passive "${w.evolvesWith}"`);
  c.stage.pools.forEach((p, i) => { for (const e of Object.keys(p.add)) if (!c.enemies[e]) bad(["stage", "pools", i, "add", e], `no enemy "${e}"`); });
  c.stage.phases.forEach((p, i) => { for (const e of Object.keys(p.pool ?? {})) if (!c.enemies[e]) bad(["stage", "phases", i, "pool", e], `no enemy "${e}"`); });
  for (const [k, b] of Object.entries(c.bosses)) b.phases.forEach((ph, pi) => ph.attacks.forEach((a, ai) => {
    const e = a.type === "summon" ? a.enemy : a.type === "dash" ? a.summon : a.type === "snare" ? a.summon : undefined;
    if (e && !c.enemies[e]) bad(["bosses", k, "phases", pi, "attacks", ai], `no enemy "${e}"`);
  }));
  if (!Object.values(c.bosses).some((b) => b.final)) bad(["bosses"], "one boss must be final");
});
export type Content = z.infer<typeof ContentSchema>;
export type ContentInput = z.input<typeof ContentSchema>;

/** Validates raw content; returns readable issues ("weapons.bolt.levels.0.damage: ...") on failure. */
export function parseContent(raw: unknown): { ok: true; content: Content } | { ok: false; issues: string[] } {
  const r = ContentSchema.safeParse(raw);
  if (r.success) return { ok: true, content: r.data };
  return { ok: false, issues: r.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) };
}

/** RFC 7386 JSON merge patch: objects merge, everything else (arrays included) replaces, null deletes. */
export function mergePatch<T>(target: T, patch: unknown): T {
  if (patch === null || typeof patch !== "object" || Array.isArray(patch)) return patch as T;
  const out: Record<string, unknown> =
    target && typeof target === "object" && !Array.isArray(target) ? { ...(target as Record<string, unknown>) } : {};
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    if (v === null) delete out[k];
    else out[k] = mergePatch(out[k], v);
  }
  return out as T;
}

/** The smallest merge patch that turns `a` into `b` (used by Studio to publish only what changed). */
export function diffPatch(a: unknown, b: unknown): unknown {
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  if (!isObj(a) || !isObj(b)) return JSON.stringify(a) === JSON.stringify(b) ? undefined : b;
  const out: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!(k in b)) out[k] = null;
    else if (!(k in a)) out[k] = b[k];
    else {
      const d = diffPatch(a[k], b[k]);
      if (d !== undefined) out[k] = d;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

/** Short stable hash of content, shown in HUD/Studio and sent with telemetry so stats split by balance version. */
export function contentHash(c: unknown): string {
  const s = JSON.stringify(c);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, "0");
}

export const curveAt = (c: Curve, seconds: number) => {
  const m = seconds / 60, v = c.base + c.perMin * m + c.perMin2 * m * m;
  return c.max === undefined ? v : Math.min(c.max, v);
};
