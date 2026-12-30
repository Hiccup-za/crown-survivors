export type Delta = { text: string; dir: -1 | 0 | 1 };

/** Below this many the percentage is noise ("+300%" is 1 player becoming 4), so the old number is shown instead. */
const SMALL = 10;
const sign = (x: number) => (x > 0 ? 1 : x < 0 ? -1 : 0) as Delta["dir"];

/** Change of a count against the period before; null when nothing was counted then (a new beta, or days before tracking began). */
export function change(now: number, before: number | undefined, show: (n: number) => string): Delta | null {
  if (!before) return null;
  if (before < SMALL) return { text: `was ${show(before)}`, dir: sign(now - before) };
  const p = Math.round((now / before - 1) * 100);
  return p ? { text: `${p > 0 ? "+" : ""}${p}%`, dir: sign(p) } : { text: "no change", dir: 0 };
}

/** Change of a share, in percentage points; null when either side rests on too few to mean anything. */
export function points(now: number, before: number | undefined, base: number, baseBefore: number | undefined): Delta | null {
  if (before === undefined || base < SMALL || (baseBefore ?? 0) < SMALL) return null;
  const d = Math.round((now - before) * 100);
  return d ? { text: `${d > 0 ? "+" : ""}${d} pts`, dir: sign(d) } : { text: "no change", dir: 0 };
}

/** Change of a length of time; null when nothing was played before. */
export const longer = (now: number, before: number | undefined, show: (n: number) => string) => (now ? change(now, before, show) : null);
