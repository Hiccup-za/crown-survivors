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
| Telemetry and analytics | Off. |

## Releasing it to everyone

1. Move `beta/index.html` to `public/index.html` and remove its `===== beta =====` block and the `BETA` checks.
2. Bring back the server side that the live game will need (cloud save for the new progress, higher shop caps, leaderboard modes): `git checkout cdaefcc -- api/_src api/_test api/migrations`, then merge in what changed since. Two fixes are needed first: the live boards must filter by `mode`, and the checks on `scores` still cap `time_s` at 1200.
3. Remove `api/_src/beta.ts`, `api/_src/beta-scores.ts` and `BETA_PASSCODE`.
