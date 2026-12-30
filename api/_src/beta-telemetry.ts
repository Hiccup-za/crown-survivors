import type pg from "pg";
import { pool } from "./db.js";
import { intMap, IP_HITS_PER_WINDOW, isObj, RUN_MIN_GAP_SECONDS, UUID_RE, validateSnapshot, type Snapshot } from "./telemetry.js";

// Beta analytics (docs/beta.md). Same idea as telemetry.ts, in the beta's own tables: nothing here reads or writes live data.
// The beta is there to find out what is out of balance, so an unexpected number is clamped and the run kept, never rejected.

export const BETA_RUN_MODES = ["classic", "endless", "daily", "weekly", "monthly", "halloween"] as const;
export type BetaRunMode = (typeof BETA_RUN_MODES)[number];

export interface BetaRun {
  mode: BetaRunMode;
  period: string;
  event_id: string | null;
  hero: string;
  result: "win" | "death" | "quit";
  death_cause: string | null;
  time_s: number;
  kills: number;
  level: number;
  gold_earned: number;
  curse: number | null;
  bosses: number | null;
  crowns: number | null;
  rituals: number | null;
  night_rank: number | null;
  embers: number | null;
  build: Record<"w" | "ps" | "evo" | "mythic" | "inf", Record<string, number>>;
  loadout: { meta: Record<string, number>; bless: string[]; mastery: number };
}

export interface BetaPing {
  install_id: string;
  session_id: string;
  version: string;
  touch: boolean;
  snap: (Snapshot & { roadmap: Record<string, unknown> }) | null;
  run: BetaRun | null;
}

const KEY_RE = /^[a-z0-9_-]{1,40}$/i;
const VERSION_RE = /^[0-9a-f]{8}$/;
const INT_MAX = 2_000_000_000;
const ROADMAP_MAX = 8000;

const int = (v: unknown, max = INT_MAX, min = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : min);
const optInt = (v: unknown) => (v == null ? null : int(v));
const key = (v: unknown) => (typeof v === "string" && KEY_RE.test(v) ? v : null);

function parseRun(r: unknown): BetaRun | null {
  if (!isObj(r)) return null;
  const mode = BETA_RUN_MODES.find((m) => m === r.mode), hero = key(r.hero);
  const result = (["win", "death", "quit"] as const).find((x) => x === r.result);
  if (!mode || !hero || !result) return null;
  const b = isObj(r.build) ? r.build : {}, l = isObj(r.loadout) ? r.loadout : {};
  const levels = (v: unknown) => intMap(v, 9999) ?? {};
  return {
    mode, hero, result,
    period: key(r.period) ?? "", event_id: key(r.event_id), death_cause: key(r.death_cause),
    time_s: int(r.time_s), kills: int(r.kills), level: int(r.level, INT_MAX, 1), gold_earned: int(r.gold_earned),
    curse: optInt(r.curse), bosses: optInt(r.bosses), crowns: optInt(r.crowns), rituals: optInt(r.rituals),
    night_rank: optInt(r.night_rank), embers: optInt(r.embers),
    build: { w: levels(b.w), ps: levels(b.ps), evo: levels(b.evo), mythic: levels(b.mythic), inf: levels(b.inf) },
    loadout: {
      meta: levels(l.meta),
      bless: isObj(l.bless) ? Object.keys(l.bless).filter((k) => KEY_RE.test(k) && (l.bless as Record<string, unknown>)[k]).slice(0, 20) : [],
      mastery: int(l.mastery),
    },
  };
}

/** Null when the ids or the run cannot be read. A save that cannot be read is left out, so it never costs us the run. */
export function parseBetaPing(body: unknown): BetaPing | null {
  if (!isObj(body)) return null;
  const { install_id, session_id } = body;
  if (typeof install_id !== "string" || !UUID_RE.test(install_id) || typeof session_id !== "string" || !UUID_RE.test(session_id)) return null;
  const run = body.run == null ? null : parseRun(body.run);
  if (body.run != null && !run) return null;
  const s = isObj(body.snap) ? validateSnapshot(body.snap) : null;
  const roadmap = isObj(body.snap) && isObj(body.snap.roadmap) && JSON.stringify(body.snap.roadmap).length <= ROADMAP_MAX ? body.snap.roadmap : {};
  return {
    install_id: install_id.toLowerCase(), session_id: session_id.toLowerCase(),
    version: typeof body.ver === "string" && VERSION_RE.test(body.ver) ? body.ver : "",
    touch: body.touch === true, snap: s?.ok ? { ...s.value, roadmap } : null, run,
  };
}

/** Requests per IP per 10-minute window. Shares telemetry_limits (pruned there) under its own key, so it never uses up a player's live limit. */
async function overLimit(c: pg.PoolClient, ip: string): Promise<boolean> {
  const { rows } = await c.query<{ hits: number }>(
    `INSERT INTO telemetry_limits (ip_hash, window_start)
     VALUES ($1, date_bin('10 minutes', now(), timestamptz '2000-01-01'))
     ON CONFLICT (ip_hash, window_start) DO UPDATE SET hits = telemetry_limits.hits + 1
     RETURNING hits`,
    [`beta-t:${ip}`],
  );
  return rows[0].hits > IP_HITS_PER_WINDOW;
}

/** Records one ping: the session, the run if there is one, and the latest save. */
export async function recordBetaPing(userId: string | null, ip: string | null, t: BetaPing): Promise<{ limited: true } | { run: boolean }> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    if (ip && (await overLimit(c, ip))) {
      await c.query("COMMIT"); // keep the hit count, write nothing else
      return { limited: true };
    }
    let stored = false;
    if (t.run) {
      const r = t.run;
      const ins = await c.query(
        `INSERT INTO beta_runs (install_id, session_id, user_id, version, mode, period, event_id, hero, result, death_cause, time_s, kills, level,
           gold_earned, curse, bosses, crowns, rituals, night_rank, embers, build, loadout)
         SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21::jsonb, $22::jsonb
         WHERE NOT EXISTS (SELECT 1 FROM beta_runs WHERE install_id = $1 AND created_at > now() - make_interval(secs => $23))`,
        [t.install_id, t.session_id, userId, t.version, r.mode, r.period, r.event_id, r.hero, r.result, r.death_cause, r.time_s, r.kills, r.level,
          r.gold_earned, r.curse, r.bosses, r.crowns, r.rituals, r.night_rank, r.embers, JSON.stringify(r.build), JSON.stringify(r.loadout), RUN_MIN_GAP_SECONDS],
      );
      stored = ins.rowCount === 1;
    }
    await c.query(
      `INSERT INTO beta_sessions (session_id, install_id, user_id, version, touch, runs)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (session_id) DO UPDATE SET
         user_id = COALESCE(EXCLUDED.user_id, beta_sessions.user_id), runs = beta_sessions.runs + EXCLUDED.runs, last_seen = now()
       WHERE beta_sessions.install_id = EXCLUDED.install_id`,
      [t.session_id, t.install_id, userId, t.version, t.touch, stored ? 1 : 0],
    );
    if (t.snap) {
      const { gold, runs, wins, kills, best_s, max_curse, meta, ...save } = t.snap;
      await c.query(
        `INSERT INTO beta_snapshots (install_id, user_id, gold, runs, wins, kills, best_s, max_curse, meta, save)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb)
         ON CONFLICT (install_id) DO UPDATE SET
           user_id = COALESCE(EXCLUDED.user_id, beta_snapshots.user_id), gold = EXCLUDED.gold, runs = EXCLUDED.runs, wins = EXCLUDED.wins,
           kills = EXCLUDED.kills, best_s = EXCLUDED.best_s, max_curse = EXCLUDED.max_curse, meta = EXCLUDED.meta, save = EXCLUDED.save, last_seen = now()`,
        [t.install_id, userId, gold, runs, wins, kills, best_s, max_curse, JSON.stringify(meta), JSON.stringify(save)],
      );
    }
    await c.query("COMMIT");
    return { run: stored };
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
