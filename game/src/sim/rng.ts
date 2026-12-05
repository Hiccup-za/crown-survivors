// Seeded RNG (mulberry32). The sim never calls Math.random: same seed + same inputs = same run.
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 0x9e3779b9;
  }
  /** [0, 1) */
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + this.next() * (b - a);
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  angle(): number {
    return this.next() * Math.PI * 2;
  }
  /** Picks a key from {key: weight}. Iteration order is the object's insertion order, so it is stable. */
  weighted<K extends string>(w: Record<K, number>): K {
    let sum = 0;
    for (const k in w) sum += w[k];
    let r = this.next() * sum;
    let last!: K;
    for (const k in w) {
      last = k;
      r -= w[k];
      if (r < 0) return k;
    }
    return last;
  }
  state(): number {
    return this.s;
  }
}

/** Hashes a string seed ("bal-42") to a number. */
export function seedOf(s: string | number): number {
  if (typeof s === "number") return s >>> 0;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
