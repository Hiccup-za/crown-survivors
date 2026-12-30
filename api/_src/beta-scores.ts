import { pool } from "./db.js";
import { RATE_LIMIT_SECONDS } from "./scores.js";

// Beta leaderboard (docs/beta.md). Own table: beta runs never reach the live boards.

const MODES = ["classic", "endless", "daily", "weekly", "monthly"] as const;
export type BetaMode = (typeof MODES)[number];

/** Which rows count and how they rank, per sort. */
const SORTS = {
  score: { where: "true", order: "score DESC" },
  time: { where: "true", order: "time_s DESC" },
  kills: { where: "true", order: "kills DESC" },
  fastest: { where: "won", order: "curse DESC, time_s ASC" },
} as const;
export type BetaSort = keyof typeof SORTS;

export interface BetaBoard {
  mode: BetaMode;
  /** Challenge period ("2026-12-30", or "2026-12" for monthly); empty for classic and endless. */
  period: string;
  sort: BetaSort;
}

export interface BetaScore {
  hero: string;
  curse: number;
  won: boolean;
  time_s: number;
  kills: number;
  bosses: number;
  mode: BetaMode;
  period: string;
  score: number;
  metadata: Record<string, unknown>;
}

const HERO_RE = /^[a-z0-9_-]{1,32}$/i;
const PERIOD_RE = /^\d{4}-\d{2}(-\d{2})?$/;
const METADATA_MAX = 2000;
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isMode = (v: unknown): v is BetaMode => MODES.includes(v as BetaMode);
const isChallenge = (m: BetaMode) => m !== "classic" && m !== "endless";

/** Board from query parameters, or null when they are not valid. */
export function parseBetaBoard(q: Record<string, string | undefined>): BetaBoard | null {
  const mode = q.mode ?? "classic", sort = q.sort ?? "score", period = q.period ?? "";
  if (!isMode(mode) || !Object.hasOwn(SORTS, sort)) return null;
  if (isChallenge(mode) ? !PERIOD_RE.test(period) : period !== "") return null;
  return { mode, period, sort: sort as BetaSort };
}

export function validateBetaScore(body: unknown): { ok: true; value: BetaScore } | { ok: false; error: string } {
  const bad = (error: string) => ({ ok: false as const, error });
  if (!body || typeof body !== "object") return bad("body must be a JSON object");
  const b = body as Record<string, unknown>;
  if (typeof b.hero !== "string" || !HERO_RE.test(b.hero)) return bad("hero must be 1-32 chars [a-z0-9_-]");
  if (!isInt(b.curse, 0, 5)) return bad("curse must be an integer 0-5");
  if (typeof b.won !== "boolean") return bad("won must be a boolean");
  if (!isMode(b.mode)) return bad(`mode must be ${MODES.join("|")}`);
  const timeMax = b.mode === "classic" ? 1200 : 86400, bossMax = b.mode === "classic" ? 5 : 500;
  if (!isInt(b.time_s, 0, timeMax)) return bad(`time_s must be an integer 0-${timeMax}`);
  if (!isInt(b.kills, 0, 50000)) return bad("kills must be an integer 0-50000");
  if (!isInt(b.bosses, 0, bossMax)) return bad(`bosses must be an integer 0-${bossMax}`);
  if (b.won && b.mode === "classic" && b.bosses !== 5) return bad("a classic win requires bosses = 5");
  if (!isInt(b.score, 0, 2_000_000_000)) return bad("score must be a non-negative integer");
  const period = b.period ?? "";
  if (isChallenge(b.mode) ? typeof period !== "string" || !PERIOD_RE.test(period) : period !== "") return bad("period does not fit the mode");
  const metadata = b.metadata && typeof b.metadata === "object" && !Array.isArray(b.metadata) ? (b.metadata as Record<string, unknown>) : {};
  if (JSON.stringify(metadata).length > METADATA_MAX) return bad("metadata is too large");
  return {
    ok: true,
    value: { hero: b.hero, curse: b.curse, won: b.won, time_s: b.time_s, kills: b.kills, bosses: b.bosses, mode: b.mode, period: period as string, score: b.score, metadata },
  };
}

/** Stores a run, or returns null when the player posted less than RATE_LIMIT_SECONDS ago. */
export async function insertBetaScore(userId: string, s: BetaScore): Promise<number | null> {
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO beta_scores (user_id, hero, curse, won, time_s, kills, bosses, mode, period, score, metadata)
     SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb
     WHERE NOT EXISTS (
       SELECT 1 FROM beta_scores WHERE user_id = $1 AND created_at > now() - make_interval(secs => $12)
     )
     RETURNING id`,
    [userId, s.hero, s.curse, s.won, s.time_s, s.kills, s.bosses, s.mode, s.period, s.score, JSON.stringify(s.metadata), RATE_LIMIT_SECONDS],
  );
  return rows[0]?.id ?? null;
}

/** Each player's best row on the board, ranked. $1 is the mode and $2 the period; the SQL text only comes from SORTS. */
function rankedCte(sort: BetaSort): string {
  const { where, order } = SORTS[sort];
  return `
    best AS (
      SELECT DISTINCT ON (user_id) * FROM beta_scores
      WHERE mode = $1 AND period = $2 AND ${where}
      ORDER BY user_id, ${order}, created_at ASC
    ),
    ranked AS (SELECT best.*, RANK() OVER (ORDER BY ${order}) AS rank FROM best)`;
}

const COLS = `
  r.rank::int AS rank, u.handle, u.name, u.image AS avatar, r.hero, r.curse, r.won, r.time_s, r.kills, r.bosses,
  r.created_at, r.score, r.mode, r.period, r.metadata`;

export async function getBetaLeaderboard(b: BetaBoard, limit: number) {
  const { rows } = await pool.query(
    `WITH ${rankedCte(b.sort)}
     SELECT ${COLS} FROM ranked r JOIN "user" u ON u.id = r.user_id ORDER BY r.rank, r.created_at LIMIT $3`,
    [b.mode, b.period, limit],
  );
  return rows;
}

export async function getMyBetaRank(b: BetaBoard, userId: string) {
  const { rows } = await pool.query(
    `WITH ${rankedCte(b.sort)}
     SELECT ${COLS} FROM ranked r JOIN "user" u ON u.id = r.user_id WHERE r.user_id = $3`,
    [b.mode, b.period, userId],
  );
  return rows[0] ?? null;
}
