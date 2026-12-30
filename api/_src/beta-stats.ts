import { bounds, type Range, TZ } from "./admin.js";
import { pool } from "./db.js";

// The Beta view of /admin (docs/beta.md). Reads the beta tables only, as getAdminStats reads the live ones only.

const RECENT = 200;
/** Deaths are counted per minute of the run; the last bucket is everything after. */
export const DEATH_MINUTES = 20;

export interface BetaStats {
  range: { from: string; to: string; tz: string; bucket: Range["bucket"] };
  generated_at: string;
  version: string | null;
  /** Every build of the beta page that was played, oldest first, whatever the range. */
  versions: { version: string; first_at: string; runs: number; players: number; median_s: number; classic_runs: number; classic_wins: number; quits: number }[];
  kpis: {
    players: number; new_players: number; sessions: number; avg_session_s: number; signed_in_share: number; touch_share: number;
    runs: number; median_run_s: number; classic_runs: number; classic_wins: number; quits: number;
  };
  daily: { day: string; players: number; new_players: number; classic: number; endless: number; challenge: number; halloween: number }[];
  modes: { mode: string; runs: number; players: number; wins: number; quits: number; median_s: number; avg_kills: number; avg_level: number; avg_gold: number }[];
  heroes: { hero: string; runs: number; wins: number; median_s: number }[];
  deaths: { cause: string; n: number }[];
  death_minutes: number[];
  items: { kind: string; key: string; runs: number; wins: number; median_s: number; avg_level: number }[];
  upgrades: { upgrade: string; level: number; n: number }[];
  recent: Record<string, unknown>[];
}

/** version narrows runs and sessions to one build of the page; upgrades are always each player's latest save. */
export async function getBetaStats(range: Range, version: string | null): Promise<BetaStats> {
  const hourly = range.bucket === "hour", BOUNDS = bounds(range), p = [range.from, range.to, version];
  const bucketOf = (col: string) => (hourly ? `date_trunc('hour', ${col})` : `(${col} AT TIME ZONE '${TZ}')::date`);
  const series = hourly
    ? `SELECT generate_series(b.lo, b.hi - interval '1 hour', interval '1 hour') AS day FROM b`
    : `SELECT generate_series($1::date, $2::date - 1, interval '1 day')::date AS day`;
  const label = hourly ? `to_char(d.day AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')` : `d.day::text`;
  const VER = `($3::text IS NULL OR t.version = $3)`;
  const S = `s AS (SELECT t.* FROM beta_sessions t, b WHERE t.started_at >= b.lo AND t.started_at < b.hi AND ${VER})`;
  const R = `r AS (SELECT t.* FROM beta_runs t, b WHERE t.created_at >= b.lo AND t.created_at < b.hi AND ${VER})`;
  const FIRSTS = `firsts AS (SELECT install_id, min(started_at) AS at FROM beta_sessions GROUP BY install_id)`;
  const MEDIAN = `coalesce(percentile_cont(0.5) WITHIN GROUP (ORDER BY time_s), 0)::float`;
  const [versions, kpis, daily, modes, heroes, deaths, minutes, items, upgrades, recent] = await Promise.all([
    pool.query(
      `SELECT version, min(created_at) AS first_at, count(*)::int AS runs, count(DISTINCT install_id)::int AS players, ${MEDIAN} AS median_s,
         count(*) FILTER (WHERE mode = 'classic')::int AS classic_runs, count(*) FILTER (WHERE mode = 'classic' AND result = 'win')::int AS classic_wins,
         count(*) FILTER (WHERE result = 'quit')::int AS quits
       FROM beta_runs WHERE version <> '' GROUP BY version ORDER BY 2`,
    ),
    pool.query(
      `WITH ${BOUNDS}, ${S}, ${R}, ${FIRSTS}
       SELECT (SELECT count(DISTINCT install_id) FROM s)::int AS players,
         (SELECT count(DISTINCT s.install_id) FROM s JOIN firsts USING (install_id), b WHERE at >= b.lo AND at < b.hi)::int AS new_players,
         (SELECT count(*) FROM s)::int AS sessions,
         -- single-ping sessions are bounces with no length; leave them out of the average, as the live dashboard does
         coalesce((SELECT avg(extract(epoch FROM last_seen - started_at)) FROM s WHERE last_seen > started_at), 0)::float AS avg_session_s,
         coalesce((SELECT count(DISTINCT install_id) FILTER (WHERE user_id IS NOT NULL)::float / nullif(count(DISTINCT install_id), 0) FROM s), 0)::float AS signed_in_share,
         coalesce((SELECT avg(touch::int) FROM s), 0)::float AS touch_share,
         (SELECT count(*) FROM r)::int AS runs, (SELECT ${MEDIAN} FROM r) AS median_run_s,
         (SELECT count(*) FROM r WHERE mode = 'classic')::int AS classic_runs,
         (SELECT count(*) FROM r WHERE mode = 'classic' AND result = 'win')::int AS classic_wins,
         (SELECT count(*) FROM r WHERE result = 'quit')::int AS quits`,
      p,
    ),
    pool.query(
      `WITH ${BOUNDS}, days AS (${series}), ${S}, ${R}, ${FIRSTS},
       sd AS (SELECT ${bucketOf("started_at")} AS day, count(DISTINCT install_id)::int AS n FROM s GROUP BY 1),
       fd AS (SELECT ${bucketOf("at")} AS day, count(*)::int AS n FROM firsts WHERE install_id IN (SELECT install_id FROM s) GROUP BY 1),
       rd AS (SELECT ${bucketOf("created_at")} AS day, count(*) FILTER (WHERE mode = 'classic')::int AS classic, count(*) FILTER (WHERE mode = 'endless')::int AS endless,
                count(*) FILTER (WHERE mode IN ('daily', 'weekly', 'monthly'))::int AS challenge, count(*) FILTER (WHERE mode = 'halloween')::int AS halloween
              FROM r GROUP BY 1)
       SELECT ${label} AS day, coalesce(sd.n, 0) AS players, coalesce(fd.n, 0) AS new_players, coalesce(classic, 0) AS classic, coalesce(endless, 0) AS endless,
         coalesce(challenge, 0) AS challenge, coalesce(halloween, 0) AS halloween
       FROM days d LEFT JOIN sd USING (day) LEFT JOIN fd USING (day) LEFT JOIN rd USING (day) ORDER BY d.day`,
      p,
    ),
    pool.query(
      `WITH ${BOUNDS}, ${R}
       SELECT mode, count(*)::int AS runs, count(DISTINCT install_id)::int AS players, count(*) FILTER (WHERE result = 'win')::int AS wins,
         count(*) FILTER (WHERE result = 'quit')::int AS quits, ${MEDIAN} AS median_s, avg(kills)::float AS avg_kills, avg(level)::float AS avg_level, avg(gold_earned)::float AS avg_gold
       FROM r GROUP BY mode ORDER BY runs DESC`,
      p,
    ),
    pool.query(
      `WITH ${BOUNDS}, ${R} SELECT hero, count(*)::int AS runs, count(*) FILTER (WHERE result = 'win')::int AS wins, ${MEDIAN} AS median_s FROM r GROUP BY hero ORDER BY runs DESC`,
      p,
    ),
    pool.query(`WITH ${BOUNDS}, ${R} SELECT coalesce(death_cause, 'other') AS cause, count(*)::int AS n FROM r WHERE result = 'death' GROUP BY 1 ORDER BY 2 DESC`, p),
    pool.query(`WITH ${BOUNDS}, ${R} SELECT least(time_s / 60, ${DEATH_MINUTES}) AS i, count(*)::int AS n FROM r WHERE result = 'death' GROUP BY 1`, p),
    // What a run ended with. runs / kpis.runs is how often it is picked.
    pool.query(
      `WITH ${BOUNDS}, ${R}
       SELECT k.kind, e.key, count(*)::int AS runs, count(*) FILTER (WHERE r.result = 'win')::int AS wins, ${MEDIAN} AS median_s, avg(e.value::int)::float AS avg_level
       FROM r CROSS JOIN LATERAL (VALUES ('w', r.build->'w'), ('ps', r.build->'ps'), ('evo', r.build->'evo'), ('mythic', r.build->'mythic')) k(kind, obj)
         CROSS JOIN LATERAL jsonb_each_text(k.obj) e
       GROUP BY 1, 2 ORDER BY 1, runs DESC, 2`,
      p,
    ),
    pool.query(
      `WITH ${BOUNDS}, a AS (SELECT t.meta FROM beta_snapshots t, b WHERE t.last_seen >= b.lo AND t.first_seen < b.hi)
       SELECT m.key AS upgrade, m.value::int AS level, count(*)::int AS n FROM a, jsonb_each_text(a.meta) m WHERE m.value ~ '^[0-9]+$' GROUP BY 1, 2 ORDER BY 1, 2`,
      p.slice(0, 2),
    ),
    pool.query(
      `WITH ${BOUNDS}, ${R}
       SELECT r.created_at, r.version, r.mode, r.period, r.hero, r.result, r.death_cause, r.time_s, r.kills, r.level, r.gold_earned, r.curse, r.bosses, r.crowns,
         r.build, r.loadout, r.install_id, u.name, u.handle
       FROM r LEFT JOIN "user" u ON u.id = r.user_id ORDER BY r.created_at DESC, r.id DESC LIMIT ${RECENT}`,
      p,
    ),
  ]);
  const at = new Map(minutes.rows.map((r) => [Number(r.i), r.n as number]));
  return {
    range: { from: range.from, to: range.to, tz: TZ, bucket: range.bucket },
    generated_at: new Date().toISOString(),
    version,
    versions: versions.rows,
    kpis: kpis.rows[0],
    daily: daily.rows,
    modes: modes.rows,
    heroes: heroes.rows,
    deaths: deaths.rows,
    death_minutes: Array.from({ length: DEATH_MINUTES + 1 }, (_, i) => at.get(i) ?? 0),
    items: items.rows,
    upgrades: upgrades.rows,
    recent: recent.rows,
  };
}
