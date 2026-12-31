# Changelog

## [0.11.0] - 2026-12-31

Beta only. The live game is unchanged.

### Added
- The beta has a new interface in navy and gold: a tab bar on phones, a side rail on desktop, and layouts for sideways phones and tablets. The key art stays as the home screen, and Play starts a run in one tap with the hero shown above it.
- Every beta menu works with mouse, touch and keyboard: arrows or WASD to move, Enter to press, Escape to go back.
- Level-up cards are royal banners, gold for evolutions and crimson for mythics. Five cards on a phone stack as rows. The number badges always show.
- The stats panel lists the weapon and passive pairs you carry that can evolve or fuse, and the pause menu shows the full build.
- A challenge reward can be claimed on the results screen, and Play Again restarts the same challenge.
- Heroes, enemies and weapons in the beta have livelier movement, shading and hit effects.
- The Workshop serves the beta at `/beta`.

### Fixed
- Each beta leaderboard tab shows its own ranking. Before, Fastest, Survival and Kills all showed the same order.
- The New Rank button opens the board and mode the run was posted to.
- The Forge says what it does: 1% more damage per level.

## [0.10.1] - 2026-12-31

Beta only. The live game is unchanged.

### Added
- Glory in the beta: once a build is complete, XP gives a small automatic bonus per level instead of another upgrade screen. The XP bar turns gold.

### Changed
- Beta level-ups are spread over the whole run: about 65 to 75 choices in Classic, quick at the start and slower later. Elites come every 60 seconds and drop fewer picks each. Enemy health and damage grow more slowly to match.
- Endless upgrades in the beta are only offered once the build is complete, and only from chests. Each pick is worth two.
- Endless enemies in the beta give more XP the longer a run lasts.

### Fixed
- The endless stream of upgrade screens from about 3 minutes into a beta run. Every enemy in a formation counted as an elite and dropped a chest.
- After the last boss, beta Endless and Challenge runs no longer send one boss after another without a break. Bosses return on their normal timing, with more health.

## [0.10.0] - 2026-12-30

### Added
- The admin compares every headline number with the period before it: today with yesterday, this week with last week.
- The Beta view compares versions side by side: runs, players, median run, win rate and how many gave up. Its run list can be searched and filtered, and each run opens its full build.
- Links to an exact admin view: the range, beta version, day and search are in the address, and the back button works.
- Every chart in the admin has a table with its exact numbers.

### Changed
- The admin is rebuilt with bklit charts, affectUI controls and React Bits effects, in a neutral dark theme, from phones to ultrawide screens. It opens on the last 7 days instead of the finished event, and numbers stay on screen while a new range loads.
- The beta's main screen shows the key art as one clean painting with a slow camera push. The whole cast is in view and the menu runs smoother.

### Fixed
- The torn coins, ghost rings and jagged edge around King Cube on the beta's main screen are repaired, and the arena floor continues cleanly below him on phones and tablets.

### Removed
- The light rays, heat haze, embers, glow, screen flash and shake on the beta's main screen.

## [0.9.1] - 2026-12-30

### Fixed
- The 1, 2, 3 numbers on the level-up and treasure cards show again in browsers that report no mouse, such as Zen. They appear as soon as a mouse or key is used.
- The number row picks a card on keyboards where it types symbols or accents, such as French and Czech.
- Shop upgrades bought after a cloud save sync count from the next run, without a refresh.

## [0.9.0] - 2026-12-30

### Added
- A passcode-gated beta at `/?beta` with the roadmap release: new weapons, passives, enemies and mythic fusions, Endless mode, daily, weekly and monthly challenges, a tabbed shop, a stats panel and a new title screen.
- The beta starts from a copy of the player's save, then keeps its own progress and its own leaderboard. The live game, its saves and its boards are unchanged.
- Beta analytics in their own tables, separate from the live game's: every session, finished run and latest save, signed in or not. The admin dashboard has a Beta tab with runs by mode, when and how runs end, item picks, heroes, shop upgrades and the latest builds, and can show one beta version at a time.

## [0.8.0] - 2026-10-31

### Added
- The Harvest Moon boards have a Longest Survival tab that ranks each player's longest single Halloween run, with or without a crown.
- The admin dashboard's Players view shows all four Harvest Moon boards, and each row opens that player's profile.

## [0.7.2] - 2026-10-31

### Fixed
- A Halloween run whose post fails (offline, timeout, server error, expired sign-in or rate limit) is kept on the device and retried until it reaches the Harvest Moon boards, instead of being dropped.
- A run that earns a Pumpkin Crown while signed out is posted once the player signs in.
- The server stores a retried run only once, so its crowns never count twice.

## [0.7.1] - 2026-10-31

### Fixed
- Most Crowns on the Harvest Moon boards is now each player's total for the event, so every Pumpkin Crown counts, not just the crowns from their best run. Crowns already earned this event are included.
- The Most Crowns row shows the hero from the player's latest run that earned a crown, and a tied total goes to whoever reached it first.
- A run that earns a crown while signed out is always offered for posting after sign-in.

## [0.7.0] - 2026-10-30

### Added
- The asset viewer is now the Crown Survivors Workshop (`npm run workshop`; `npm run assets` still works), one local page with Assets, Playground, Balance and Reports tabs and a Play (debug) link that serves the game at `/play` without analytics.
- Playground: a configurable live run for testing mechanics, with the mode, hero, curse, start time, arena phase, every weapon and passive level, target dummies (type, count, layout, elite, pinned or moving, immortal or real HP), a held Classic or ritual boss phase, spawning, god mode and free move, plus live DPS, time to kill, computed stats, entity counts and frame times, and saved presets.
- Balance: every data table read from the running code, plus XP per level, Halloween tier scaling and ritual costs, each with its source line, Copy JSON, and a Download config.json for everything.
- An in-game debug menu in dev mode (backtick, or the DBG tab): god mode, time scale and frame step, time jumps, hitbox and FPS overlays, player, weapon and passive controls, spawning enemies and bosses, and Halloween shortcuts. Debug runs never reach the leaderboard, the save or telemetry.
- F8 bug reports: a screenshot, a note, recent errors and the full game state saved to `dev/reports/<id>/` with a README an agent can read, listed in the Workshop's Reports tab where they can be resolved and reopened.
- Any report can be replayed at that exact moment with `/play?report=<id>`, frozen, without touching saves, cloud sync or telemetry, and followed up with another report.

### Changed
- The asset viewer moved from `tools/asset-viewer/` to `tools/workshop/`.

## [0.6.0] - 2026-10-30

### Added
- An asset viewer for developers (`npm run assets`) that browses every hero, enemy, boss, pickup, icon and emblem, drawn by the live game code.
- Each asset's animations can be played, paused, stepped frame by frame and scrubbed, including attack tells, boss phases, hit flashes and silhouettes.
- The viewer has zoom with a phone 1:1 preset, arena backdrops, hitbox, grid and onion skin overlays, a lineup mode for comparing sizes, and PNG frame and sprite sheet export.
- Attack animations play live in a combat sandbox: every weapon at levels 1 to 5 and evolved, enemy ranged attacks, and each Classic and ritual boss attack with its tell, forced and repeated on a loop.
- The viewer reloads by itself when `public/index.html` changes, runs offline without touching saves, and is never deployed.

## [0.5.0] - 2026-10-30

### Added
- The admin dashboard has 24, 48 and 72 hour ranges that roll with the clock and chart players and runs per hour.
- The Players tab follows the same hour ranges, listing everyone active in the last 24, 48 or 72 hours.
- The admin stats and players endpoints accept `?hours=N` (1 to 168) for a rolling window bucketed by hour.

## [0.4.2] - 2026-10-30

### Changed
- The README is now a short overview with a quick start, and the full setup, deploy, API and event details live in a new development guide under `docs/`.

### Removed
- The Flight Games section from the README.

## [0.4.1] - 2026-10-30

### Fixed
- Cloud save now syncs in production: save uploads were rejected before reaching the server, so no account had synced yet.

## [0.4.0] - 2026-10-30

### Added
- Cloud save: players signed in with X keep one save across all their devices, including gold, upgrades, heroes, codex, stats, settings and leaderboard bests.
- Saves already on several devices are merged on first sign-in, so nobody loses progress, and duplicate purchases come back as gold.
- Progress made offline or while signed out syncs to its account later, and progress from another account on the same device is kept aside until that account signs in again.
- Admin player profiles open on the account's cloud save, with each device's last upload still available as history.
- A guide to the browser end-to-end harness used to test cloud save, for turning it into an official test.

### Changed
- The admin player list shows an account's cloud save numbers when it has one.

## [0.3.0] - 2026-10-30

### Added
- A Players tab on /admin lists everyone who played in the chosen range or on a single day, with search by X handle, name or device id.
- The Players tab shows the all-time leaderboard, and every row opens that player's profile.
- Player profiles show gold, shop upgrades, unlocked heroes, codex, leaderboard ranks and recent runs, for X accounts and for players who never signed in.
- Accounts that played on more than one device show each device's save separately until cloud save ships.

### Changed
- The /admin dashboard now fills wide screens, lays charts out in as many columns as fit, and works on phones and touch screens.

## [0.2.0] - 2026-10-30

### Changed
- The /admin page shows only a sign-in card when you are signed out, headed "Sign in" with no extra copy.
- Sending a sign-in link now confirms with "Sent".

### Removed
- The Mock data toggle, "View mock data" buttons and `?mock=1` option on the /admin dashboard.
