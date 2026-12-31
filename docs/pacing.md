# Pacing: levels, chests and Glory (beta)

One XP curve and one table (`PACE` in `beta/index.html`) serve every mode in the [beta](beta.md). The live game does not use any of this.

## The loop it fixes

| Cause | Fix |
| --- | --- |
| Every enemy in a formation spawned as an elite, and every elite drops a chest: about 250 screens a minute from 3:00 | Formations are normal enemies |
| After the last boss, Endless and Challenge sent the next boss the moment one died, each with a chest | A new cycle: bosses come back on their usual timing, with the health growth since their first visit |
| Levels came faster than the build could use them | A steeper XP curve, elites every 60 s instead of 42 s, fewer picks per chest |

## The rule

A full build is roughly 100 to 180 picks, depending on slots and mythic fusions. Level-ups and chests spread them over the run.
A Classic run gives about 65 to 75 real picks, from 7 a minute at the start to 3 a minute at the end, so it never runs out.

| Classic boss | I 2:00 | II 4:30 | III 7:00 | IV 10:00 | V 13:10 |
| --- | --- | --- | --- | --- | --- |
| Real picks | 12 | 30 | 45 | 57 | 68 |

## After the build is done

Only long Endless and Halloween runs get here.

| Source | Gives |
| --- | --- |
| XP | **Glory**: +2% damage and +3 max HP per level, automatic, no screen. Costs 1500 XP, plus 60 per level already earned |
| Chest | One screen with at most one bonus card. An upgrade card stacks 2 per pick, so a x2 chest gives 4 |

If new slots open later, normal level-ups resume until they are full. Glory lasts for the run. Crown Mastery in the Forge is separate and permanent.

## Borrowed from

- **Diablo 4, Paragon**: at the level cap, XP moves to its own track with a rising cost. That is Glory.
- **Path of Exile, area level**: what a kill is worth depends on how hard the content is. That is `tierXp` and `endXp`.

## Tuning

| Dial | Effect |
| --- | --- |
| `need(l)`, the .85 | Higher = later builds. The main dial for Classic |
| `PACE.endXp`, `PACE.tierXp` | Extra XP as Endless and Halloween get harder |
| `PACE.elite`, `PACE.chest` | Seconds between elites, and picks per chest |
| `PACE.stack`, `PACE.glory` | Power after the build is done |

Enemy growth (`foeHp`, `foeDmg`) is tuned to this curve. Change them together: a slower curve on its own makes the middle of the run much harder.

## Measured

Autopilot runs of the real beta script, December 2026. A bot is not a player, so compare versions in the admin's Beta view.

| | Before | Loop fixes only | With the new pacing |
| --- | --- | --- | --- |
| Classic: nothing left to pick | about 3:00 | almost never | never |
| Classic: screens with no real choice, per minute after that | about 260 | 0 | 0 |
| Classic: screens per run | over 2,000 | about 107 | about 65 to 72 |
| Endless: nothing left to pick | about 3:00 | about 22:00 | about 41:00 |
| Classic wins, fresh / upgraded save | not compared | 8 / 14 of 16 | 12 / 12 of 16 |

A beta run's `level` counts Glory levels too.
