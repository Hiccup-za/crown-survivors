/** Deterministic UTC daily / weekly / monthly challenge seeds (sync with public/index.html). */

export type ChallengePeriod = "daily" | "weekly" | "monthly";

const PERIOD_FMT: Record<ChallengePeriod, (d: Date) => string> = {
  daily: (d) => d.toISOString().slice(0, 10),
  weekly: (d) => {
    const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const day = x.getUTCDay() || 7;
    x.setUTCDate(x.getUTCDate() - day + 1);
    return x.toISOString().slice(0, 10);
  },
  monthly: (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
};

/** FNV-1a 32-bit */
export function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mulberry32 PRNG from a 32-bit seed. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ChallengeModifiers {
  id: string;
  period: ChallengePeriod;
  periodKey: string;
  seed: number;
  curse: number;
  enemyHp: number;
  enemySpd: number;
  playerDmg: number;
  gold: number;
  label: string;
}

const MOD_POOL = [
  { key: "glass", label: "Glass Cannon", playerDmg: 1.35, enemyHp: 1.15 },
  { key: "iron", label: "Iron Horde", enemyHp: 1.4, enemySpd: 1.1 },
  { key: "swift", label: "Swift Court", enemySpd: 1.25 },
  { key: "greed", label: "Royal Tax", gold: 1.5, enemyHp: 1.1 },
  { key: "curse", label: "High Curse", curse: 2 },
  { key: "austere", label: "Austere", playerDmg: 0.85, gold: 0.7 },
] as const;

export function challengeSeed(period: ChallengePeriod, at = new Date()): ChallengeModifiers {
  const periodKey = PERIOD_FMT[period](at);
  const seed = fnv1a(`crown-survivors|challenge|${period}|${periodKey}`);
  const rng = mulberry32(seed);
  const pick = MOD_POOL[Math.floor(rng() * MOD_POOL.length)]! as (typeof MOD_POOL)[number] & {
    enemyHp?: number;
    enemySpd?: number;
    playerDmg?: number;
    gold?: number;
    curse?: number;
  };
  const curse = pick.curse ?? (rng() < 0.3 ? 1 : 0);
  return {
    id: `${period}-${periodKey}`,
    period,
    periodKey,
    seed,
    curse,
    enemyHp: pick.enemyHp ?? 1,
    enemySpd: pick.enemySpd ?? 1,
    playerDmg: pick.playerDmg ?? 1,
    gold: pick.gold ?? 1,
    label: pick.label,
  };
}

export function allChallenges(at = new Date()): ChallengeModifiers[] {
  return (["daily", "weekly", "monthly"] as const).map((p) => challengeSeed(p, at));
}