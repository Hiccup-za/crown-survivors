# Beta

The roadmap release runs as a private beta next to the live game.

- **Open it:** `https://crown-survivors.vercel.app/?beta`, then enter the passcode. The browser stays signed in to the beta for 30 days.
- **Passcode:** the `BETA_PASSCODE` environment variable in Vercel. Redeploy after changing it. A new passcode locks everyone out until they enter it. Unset closes the beta.

## How it is gated

The beta page is `beta/index.html`. It is outside `public/`, so only the API function can serve it, and `api/_src/beta.ts` does that only for a browser that entered the passcode. An IP gets 10 tries per 10 minutes.

This keeps players out, not readers: the repository is public, so the beta's source is too.

## What it shares with the live game

| | Beta |
| --- | --- |
| Progress | Starts from a copy of the live save on that device, then stays separate (`crownsurv_beta_v1`). No cloud save. |
| Leaderboard | Own table, `beta_scores` (migration 006). Until that migration is applied, the beta shows scores from the device only. |
| Sign-in | Same X account. |
| Event boards | Read only. |
| Analytics | Own tables (migration 007) and its own view in `/admin`. Live stats never include beta play. No Databuddy. |

## Pacing

The beta has its own XP curve, chest rules and Endless boss cycles: [pacing.md](pacing.md).

## Analytics

Every beta player is recorded, signed in or not, through `POST /api/beta/t` (`api/_src/beta-telemetry.ts`). It works like the live game's
telemetry (`docs/telemetry.md`) but writes only to the beta's tables:

| Table | Grain |
| --- | --- |
| `beta_sessions` | One row per page load. |
| `beta_runs` | One row per finished run: mode, hero, result, what dealt the last hit, time, kills, level, gold, the full build (weapons, passives, evolutions, mythics) and what the run started with. |
| `beta_snapshots` | Latest beta save per device: gold, shop upgrades, heroes, codex and the beta's own progress. |

- **See it:** `/admin`, Beta view (`GET /api/admin/beta`, `api/_src/beta-stats.ts`).
- **Before and after a change:** each run carries `version`, a hash of the beta page it was played on. Any edit to `beta/index.html` starts a new version, and the Beta view compares versions side by side or shows one at a time.
- **Not recorded:** a run whose tab is closed before it ends, the same as the live game.
- An unexpected number is clamped and the run kept. Until migration 007 is applied, nothing is recorded and the game plays as normal.

## Releasing it to everyone

1. Move `beta/index.html` to `public/index.html` and remove its `===== beta =====` block and the `BETA` checks.
2. Bring back the server side that the live game will need (cloud save for the new progress, higher shop caps, leaderboard modes): `git checkout cdaefcc -- api/_src api/_test api/migrations`, then merge in what changed since. Two fixes are needed first: the live boards must filter by `mode`, and the checks on `scores` still cap `time_s` at 1200.
3. Remove `api/_src/beta.ts`, `api/_src/beta-scores.ts`, `api/_src/beta-telemetry.ts`, `api/_src/beta-stats.ts`, the admin's Beta view (`admin/src/views/beta.tsx`) and `BETA_PASSCODE`.
