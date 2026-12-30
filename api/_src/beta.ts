import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { type Context, Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { Session } from "./auth.js";
import { parseBetaPing, recordBetaPing } from "./beta-telemetry.js";
import { getBetaLeaderboard, getMyBetaRank, insertBetaScore, parseBetaBoard, validateBetaScore } from "./beta-scores.js";
import { pool } from "./db.js";
import { RATE_LIMIT_SECONDS } from "./scores.js";
import { ipHash, TELEMETRY_MAX_BYTES } from "./telemetry.js";

// Passcode-gated beta (docs/beta.md). The page lives in beta/, outside public/, so this function is the only way to
// get it. BETA_PASSCODE is an environment variable because the repository is public. Unset means closed.

const COOKIE = "cs_beta";
const COOKIE_DAYS = 30;
/** Passcode tries per IP per 10-minute window. */
export const BETA_TRIES_PER_WINDOW = 10;

const passcode = () => process.env.BETA_PASSCODE?.trim() || null;
const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** Cookie value for the current passcode: changing the passcode locks everyone out again. Null when the beta is closed. */
function accessToken(): string | null {
  const code = passcode(), secret = process.env.BETTER_AUTH_SECRET;
  return code && secret ? createHmac("sha256", secret).update(`beta|${code}`).digest("hex") : null;
}

function hasAccess(c: Context): boolean {
  const want = accessToken(), got = getCookie(c, COOKIE);
  return !!want && !!got && same(got, want);
}

const clientIp = (c: Context) => ipHash(c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || c.req.header("x-real-ip"));

/** Counts a passcode try against the IP. Shares telemetry_limits (pruned there) under its own key. */
async function tooManyTries(c: Context): Promise<boolean> {
  const ip = clientIp(c);
  if (!ip) return false;
  const { rows } = await pool.query<{ hits: number }>(
    `INSERT INTO telemetry_limits (ip_hash, window_start)
     VALUES ($1, date_bin('10 minutes', now(), timestamptz '2000-01-01'))
     ON CONFLICT (ip_hash, window_start) DO UPDATE SET hits = telemetry_limits.hits + 1
     RETURNING hits`,
    [`beta:${ip}`],
  );
  return rows[0].hits > BETA_TRIES_PER_WINDOW;
}

let game: string | undefined;
/** The page carries a hash of itself, so every run says which build of the beta it was played on. */
const stampVersion = (html: string) => html.replace("__BETA_VERSION__", createHash("sha256").update(html).digest("hex").slice(0, 8));
const gameHtml = () => (game ??= stampVersion(readFileSync(new URL("../../beta/index.html", import.meta.url), "utf8")));

const gatePage = (message = "", closed = false) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#2a1d10">
<title>Beta access · Crown Survivors</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:20px;background:#2a1d10;color:#3b2a1a;font:bold 16px/1.5 "Courier New",Courier,monospace}
main{width:100%;max-width:360px;padding:28px 24px;background:#f3e2b8;border:4px solid #1e140a;border-radius:16px;box-shadow:0 6px 0 rgba(0,0,0,.35);text-align:center}
h1{margin:0 0 4px;font-size:24px;color:#7d2618}
p{margin:0 0 20px}
label{display:block;margin-bottom:6px;text-align:left;font-size:14px}
input,button{width:100%;min-height:48px;font:inherit;border:3px solid #1e140a;border-radius:10px}
input{padding:0 14px;background:#fff8e4;color:inherit;letter-spacing:.08em}
button{margin-top:14px;background:#a83a24;color:#fff3c4;cursor:pointer}
button:hover{background:#8f2f1c}
:focus-visible{outline:3px solid #2f6b9a;outline-offset:2px}
.err{margin:10px 0 0;color:#8f1d10;font-size:14px;text-align:left}
a{color:#7d2618}
.back{margin:18px 0 0;font-size:14px}
</style></head><body><main>
<h1>Beta access</h1>
${closed ? "<p>The beta is closed right now.</p>" : `<p>Enter your passcode to play.</p>
<form method="post" action="/beta">
<label for="passcode">Passcode</label>
<input id="passcode" name="passcode" required maxlength="64" autofocus autocomplete="off" autocapitalize="characters" spellcheck="false"${message ? ' aria-invalid="true" aria-describedby="err"' : ""}>
${message ? `<p class="err" id="err" role="alert">${message}</p>` : ""}
<button>Play the beta</button>
</form>`}
<p class="back"><a href="/">Play the live game</a></p>
</main></body></html>`;

/** GET and POST /beta. Mounted before the session lookup: it needs no account. */
export const betaPage = new Hono();

betaPage.use(async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  c.header("X-Robots-Tag", "noindex");
  await next();
});

betaPage.get("/", (c) => {
  if (!accessToken()) return c.html(gatePage("", true), 404);
  return hasAccess(c) ? c.html(gameHtml()) : c.html(gatePage(), 401);
});

betaPage.post("/", async (c) => {
  const code = passcode(), token = accessToken();
  if (!code || !token) return c.html(gatePage("", true), 404);
  if (await tooManyTries(c)) return c.html(gatePage("Too many tries. Wait 10 minutes and try again."), 429);
  const given = (await c.req.parseBody()).passcode;
  if (typeof given !== "string" || !same(given.trim(), code)) return c.html(gatePage("That passcode is not right."), 401);
  setCookie(c, COOKIE, token, {
    path: "/",
    httpOnly: true,
    secure: !!process.env.VERCEL,
    sameSite: "Lax",
    maxAge: COOKIE_DAYS * 86400,
  });
  return c.redirect("/beta", 303);
});

/** /api/beta/*: the beta's own analytics and leaderboard. Mounted after the session lookup. */
export const betaApi = new Hono<{ Variables: { user: Session["user"] | null } }>();

betaApi.use(async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  if (!hasAccess(c)) return c.json({ error: "beta passcode required" }, 403);
  await next();
});

/** Session, latest save and finished run of every beta player, signed in or not. */
betaApi.post("/t", async (c) => {
  const text = await c.req.text();
  if (text.length > TELEMETRY_MAX_BYTES) return c.json({ error: "payload too large" }, 413);
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {}
  const ping = parseBetaPing(body);
  if (!ping) return c.json({ error: "bad ids or run" }, 400);
  const res = await recordBetaPing(c.get("user")?.id ?? null, clientIp(c), ping);
  return "limited" in res ? c.json({ error: "too many requests" }, 429) : c.json({ ok: true, run: res.run });
});

const BOARD_ERROR = "bad mode, period or sort";

betaApi.post("/scores", async (c) => {
  const user = c.get("user");
  if (!user) return c.json({ error: "sign in required" }, 401);
  const v = validateBetaScore(await c.req.json().catch(() => null));
  if (!v.ok) return c.json({ error: v.error }, 400);
  const id = await insertBetaScore(user.id, v.value);
  if (id === null) {
    c.header("Retry-After", String(RATE_LIMIT_SECONDS));
    return c.json({ error: `one submission per ${RATE_LIMIT_SECONDS}s` }, 429);
  }
  return c.json({ ok: true, id }, 201);
});

betaApi.get("/leaderboard", async (c) => {
  const board = parseBetaBoard(c.req.query());
  if (!board) return c.json({ error: BOARD_ERROR }, 400);
  return c.json({ ...board, rows: await getBetaLeaderboard(board, 50) });
});

betaApi.get("/me/rank", async (c) => {
  const user = c.get("user");
  if (!user) return c.json({ error: "sign in required" }, 401);
  const board = parseBetaBoard(c.req.query());
  if (!board) return c.json({ error: BOARD_ERROR }, 400);
  const row = await getMyBetaRank(board, user.id);
  return c.json({ ...board, rank: row?.rank ?? null, row });
});
