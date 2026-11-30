# Crown Survivors 3D

The Three.js rebuild of Crown Survivors Classic: low-poly 3D with a fixed tilted camera, a deterministic
simulation, and every balance number in validated data files with tools around them.

```bash
cd game && npm install
npm run dev          # game at http://localhost:8799, Balance Studio at /studio.html
npm test             # schema, determinism and sim tests (vitest)
npm run sim          # headless bot sweep, see below
npm run build        # dist/ (Vercel builds it into public/3d, served at /3d and /studio)
```

Dev server: `/api` is proxied to production by default (`API_TARGET=http://localhost:3000` for `vercel dev`).
Backtick opens the debug pane (god mode, time scale, spawn, jump to boss). `?bot=1` lets the bot play,
`?seed=N` fixes the run seed, `?speed=4` runs faster, `?nolive` ignores the live balance patch.

## Layout

| Path | What lives there | Rule |
| --- | --- | --- |
| `content/*.json` | Every number: heroes, weapons, passives, enemies, bosses, stage, player, endless, meta | Source of truth. Edit here or in Studio |
| `src/content/schema.ts` | Zod schemas, cross-reference checks, merge/diff patches, curves | Field descriptions show up as Studio tooltips |
| `src/sim/` | Fixed 60 Hz simulation: spawning, weapons, bosses, drafts, bot, headless runner | No Three.js, no DOM, no `Math.random` |
| `src/render/` | Three.js `WebGPURenderer` (WebGL 2 fallback), procedural models, one `InstancedMesh` per kind | Reads the sim, never writes it |
| `src/ui/`, `src/game/` | DOM HUD and screens, input, audio, boot and loop | |
| `src/studio/` | Balance Studio (tables, curves, simulate, live config, player stats) | |
| `src/net/` | Remote config fetch and run telemetry | |

## Balancing workflow

1. **Edit** in Balance Studio (`/studio.html`). Every cell is validated as you type; derived columns
   (DPS per level, enemy HP at 5 and 10 minutes, time-to-kill) and curve charts redraw on each edit.
   With *Live link* on, open game tabs pick up each valid edit within 250 ms.
2. **Simulate** before playing: seeded bot runs in Web Workers, on the saved and the edited numbers with the
   same seeds, so the difference is your edit and not luck. From a terminal: `npm run sim -- --runs 200
   --against main` compares against another git ref; `--patch file.json` applies a Studio export first.
3. **Save to files** writes `content/*.json` (dev server only). Commit them like code.
4. **Publish live** (Studio, *Live config*) sends the diff against this build's bundled numbers to
   `POST /api/admin/balance`. Players fetch `GET /api/balance` at boot; the game merges and validates it and
   ignores an invalid patch. Every publish is kept; any older one can be made live again.
5. **Verify** with *Player stats*: real runs from the 3D client, split by balance version, with death
   minute, causes, hero win rates and item pick rate vs win rate with and without.

Admin actions need the `/admin` magic-link session (same origin).
