/** Permanent Meta Shop (META in public/index.html). Keep in sync with the game client. */

/** Shop upgrade base prices: level n costs base * n; total through L is base * L * (L + 1) / 2. */
export const META_BASE: Record<string, number> = {
  might: 90,
  hp: 75,
  armor: 180,
  speed: 90,
  magnet: 60,
  greed: 120,
  reroll: 150,
  choice: 600,
  revive: 750,
  slotW: 400,
  slotP: 400,
};

/** Maximum rank per shop upgrade. */
export const META_MAX: Record<string, number> = {
  might: 20,
  hp: 20,
  armor: 6,
  speed: 10,
  magnet: 10,
  greed: 10,
  reroll: 5,
  choice: 2,
  revive: 2,
  slotW: 4,
  slotP: 4,
};

export const META_VALUE_CAP = Math.max(...Object.values(META_MAX));

/** Clamp meta ranks to known keys and caps (unknown keys are dropped). */
export function clampMeta(meta: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(meta)) {
    const cap = META_MAX[k];
    if (cap === undefined || !Number.isInteger(v) || v < 0) continue;
    out[k] = Math.min(v, cap);
  }
  return out;
}