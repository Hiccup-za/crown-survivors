import { pool } from "./db.js";
import { bounds, type Range } from "./admin.js";

// Live balance for the 3D client: published JSON merge patches over the game's bundled content, and
// balance stats from telemetry_runs. The game validates every patch with its own schema before using it,
// so the server only checks shape and size here.

export const BALANCE_MAX_BYTES = 64 * 1024;
const HASH_RE = /^[0-9a-f]{8}$/;
const KEY_RE = /^[a-z0-9-]{1,32}$/;
const MAX_DEPTH = 8;

type V<T> = { ok: true; value: T } | { ok: false; error: string };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export interface PublishInput {
  patch: Record<string, unknown>;
  note: string;
  hash: string | null;
}

function depth(v: unknown, d = 0): number {
  if (Array.isArray(v)) return Math.max(d, ...v.map((x) => depth(x, d + 1)));
  if (isObj(v)) return Math.max(d, ...Object.values(v).map((x) => depth(x, d + 1)));
  return d;
}

/** Top-level keys must be content files; values must be objects (merge patches) or null. */
const FILES = ["heroes", "weapons", "passives", "enemies", "bosses", "stage", "player", "endless", "meta"];

export function validatePublish(body: unknown): V<PublishInput> {
  if (!isObj(body)) return { ok: false, error: "body must be a JSON object" };
  const { patch, note, hash } = body;
  if (!isObj(patch)) return { ok: false, error: "patch must be an object" };
  for (const [k, v] of Object.entries(patch)) {
    if (!FILES.includes(k)) return { ok: false, error: `patch.${k} is not a content file` };
    if (v !== null && !isObj(v)) return { ok: false, error: `patch.${k} must be an object` };
    if (isObj(v) && k !== "stage" && k !== "player") for (const id of Object.keys(v)) if (!KEY_RE.test(id)) return { ok: false, error: `patch.${k}.${id}: bad id` };
  }
  if (JSON.stringify(patch).length > BALANCE_MAX_BYTES) return { ok: false, error: "patch too large" };
  if (depth(patch) > MAX_DEPTH) return { ok: false, error: "patch nested too deeply" };
  if (typeof note !== "string" || !note.trim() || note.length > 280) return { ok: false, error: "note must be 1-280 chars" };
  if (hash != null && (typeof hash !== "string" || !HASH_RE.test(hash))) return { ok: false, error: "hash must be 8 hex chars" };
  return { ok: true, value: { patch, note: note.trim(), hash: (hash as string | null) ?? null } };
}

export async function getActiveBalance(): Promise<{ version: number; patch: unknown; note: string | null; hash: string | null }> {
  const r = await pool.query(`SELECT id, patch, note, hash FROM balance_configs WHERE active LIMIT 1`);
  const row = r.rows[0];
  return row ? { version: row.id, patch: row.patch, note: row.note, hash: row.hash } : { version: 0, patch: null, note: null, hash: null };
}

export async function listBalance(limit = 50) {
  const r = await pool.query(
    `SELECT id, patch, note, hash, published_by, active, created_at FROM balance_configs ORDER BY id DESC LIMIT $1`,
    [limit],
  );
  return r.rows;
}

/** Inserts the patch as the one active config. */
export async function publishBalance(p: PublishInput, by: string): Promise<number> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query(`UPDATE balance_configs SET active = false WHERE active`);
    const r = await c.query(
      `INSERT INTO balance_configs (patch, note, hash, published_by, active) VALUES ($1, $2, $3, $4, true) RETURNING id`,
      [JSON.stringify(p.patch), p.note, p.hash, by],
    );
    await c.query("COMMIT");
    return r.rows[0].id;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Makes an earlier config the active one (rollback). Null id turns live config off. */
export async function activateBalance(id: number | null): Promise<boolean> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    if (id !== null) {
      const ok = await c.query(`SELECT 1 FROM balance_configs WHERE id = $1`, [id]);
      if (!ok.rowCount) { await c.query("ROLLBACK"); return false; }
    }
    await c.query(`UPDATE balance_configs SET active = false WHERE active`);
    if (id !== null) await c.query(`UPDATE balance_configs SET active = true WHERE id = $1`, [id]);
    await c.query("COMMIT");
    return true;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/**
 * Balance stats for one client in a range, optionally one balance version.
 * Pick rate per item = runs that took it ÷ runs whose drafts offered it.
 */
export async function getBalanceStats(range: Range, client: string, version: number | null) {
  const where = `r.created_at >= b.lo AND r.created_at < b.hi AND r.client = $3 AND ($4::int IS NULL OR COALESCE(r.balance_version, 0) = $4)`;
  const args = [range.from, range.to, client, version];
  const q = (sql: string) => pool.query(`WITH ${bounds(range)}, runs AS (SELECT r.* FROM telemetry_runs r, b WHERE ${where}) ${sql}`, args);
  const [tot, vers, heroes, deaths, causes, items] = await Promise.all([
    q(`SELECT count(*)::int AS runs, count(*) FILTER (WHERE result = 'win')::int AS wins FROM runs`),
    q(`SELECT COALESCE(balance_version, 0) AS version, count(*)::int AS runs, avg((result = 'win')::int)::float AS win_rate
       FROM runs GROUP BY 1 ORDER BY 1 DESC`),
    q(`SELECT hero, count(*)::int AS runs, avg((result = 'win')::int)::float AS win_rate,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY time_s)::float AS median_time
       FROM runs GROUP BY hero ORDER BY runs DESC`),
    q(`SELECT (time_s / 60)::int AS minute, count(*)::int AS runs FROM runs WHERE result = 'death' GROUP BY 1 ORDER BY 1`),
    q(`SELECT COALESCE(death_cause, 'unknown') AS cause, count(*)::int AS runs FROM runs WHERE result = 'death' GROUP BY 1 ORDER BY 2 DESC`),
    // Items: offered keys come from offers; taken keys from the build (w, ps, evo, inf → w:, p:, v:, i:).
    q(`, offered AS (
         SELECT r.id, o.key, o.value::int AS n, r.result FROM runs r, jsonb_each_text(COALESCE(r.offers, '{}'::jsonb)) o
       ), taken AS (
         SELECT r.id, 'w:' || k AS key FROM runs r, jsonb_object_keys(COALESCE(r.build->'w', '{}'::jsonb)) k
         UNION SELECT r.id, 'p:' || k FROM runs r, jsonb_object_keys(COALESCE(r.build->'ps', '{}'::jsonb)) k
         UNION SELECT r.id, 'v:' || k FROM runs r, jsonb_object_keys(COALESCE(r.build->'evo', '{}'::jsonb)) k
         UNION SELECT r.id, 'i:' || k FROM runs r, jsonb_object_keys(COALESCE(r.build->'inf', '{}'::jsonb)) k
       ), per AS (
         SELECT o.key, sum(o.n)::int AS offered, count(DISTINCT o.id)::int AS runs_offered,
           count(DISTINCT t.id)::int AS picked_runs,
           avg((o.result = 'win')::int) FILTER (WHERE t.id IS NOT NULL)::float AS win_rate_with,
           avg((o.result = 'win')::int) FILTER (WHERE t.id IS NULL)::float AS win_rate_without
         FROM offered o LEFT JOIN taken t ON t.id = o.id AND t.key = o.key
         GROUP BY o.key
       )
       SELECT key, offered, runs_offered, picked_runs,
         CASE WHEN runs_offered > 0 THEN picked_runs::float / runs_offered ELSE 0 END AS pick_rate,
         COALESCE(win_rate_with, 0) AS win_rate_with, COALESCE(win_rate_without, 0) AS win_rate_without
       FROM per ORDER BY pick_rate DESC`),
  ]);
  return {
    range: { from: range.from, to: range.to },
    runs: tot.rows[0].runs,
    wins: tot.rows[0].wins,
    versions: vers.rows,
    heroes: heroes.rows,
    death_minute: deaths.rows,
    causes: causes.rows,
    items: items.rows,
  };
}
