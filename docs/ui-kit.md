# UI kit

How the menus, HUD and dialogs of the beta (`beta/index.html`) are drawn. The live game does not use this. Style name: Royal Court. Midnight navy surfaces, gold trim, chunky display type. Events swap the palette, not the layout.

## Units

All UI is drawn between `uiB()` and `uiE()` in **dp**. 1 dp = 1 px on a 360 wide phone.

- `vw`, `vh`: screen size in dp. `sT`, `sB`, `sX`: safe areas.
- `wide`: true at 760 dp or more in landscape. Phones get a bottom dock and one column, desktop gets a left rail and two columns.
- Inside the pair `U` is 1. `UK` holds the real scale, for the few things that need pixels (`btns`, `cardBox`, `uiParts`).

## Theme

`Q` is the current palette, picked by `theme()` from `TH.classic` or `TH.halloween`.

| Key | Use |
| --- | --- |
| `ink` | Outlines and shade |
| `bg`, `bg2` | Page background |
| `pan`, `ras`, `hi` | Panel, raised surface, selected surface |
| `ln`, `sub`, `txt` | Lines, secondary text, text |
| `acc`, `lip`, `lo` | Accent, its darker lip, its gradient end |

`OK`, `BAD`, `BLUE`, `VIO` and `ORG` mean the same thing in every theme. `mix()` takes hex colours only.

## Text

- `D` / `DO`: display face (Lilita One), plain / outlined. `T`: body face (Nunito). `ttl`: big two-tone title.
- `fs(text, width, size)` returns a size that fits. `cut` shortens, `para` wraps. Use one of them for any text that can grow.
- Both fonts are embedded as latin subsets. Licence: [fonts-license.md](fonts-license.md).

## Parts

- `btn(key, label, X, Y, w, h, onTap, opts)`: `v` is the variant. One `pri` per screen. `main: 1` marks the button Enter presses first.
- `tap(key, …)`: a bare hit area. Returns hover and press amounts from 0 to 1.
- `seg` tabs, `tog` switch, `pnl` panel, `bar`, `pips`, `chp` chip, `gly` icon (paths in `ICO`).
- `scrl(id, …)`: scroll area with drag, wheel and momentum. Taps inside it fire on release, so a drag never picks a row.
- `pic(id, key, …)`: keeps a HUD part as a picture until its key changes. Use it for anything outlined that is on screen during a run.
- `ent`, `ent2`: entrance animations. They stand still when the player asks for reduced motion.

## Screens

- Add a page: a draw function in `PAGES`, an entry in `NAVS()`, and `page(title, sub)` for the frame. It returns the content box.
- `nav(scene)` switches menus instantly. `go(scene)` plays the iris and is only for entering or leaving a run.
- `dlg` holds an open dialog. It covers any page and blocks what is behind it.
- Home paints the key art (`homeArt`) and falls back to the checker when the picture cannot load. Challenges is a page without its own tab: `page(title, sub, back)` adds the back arrow.
- Once the build is done ([pacing.md](pacing.md)), the XP bar turns gold and the level badge shows Glory: `lvBadge(X, Y, n, pop, 1)`. Use `bossIn()` for anything that depends on the next boss, since bosses return in cycles.
- Level-up cards are banners: `cbD(i, n)` places them, `flag()` draws one. Five cards on a phone become rows, drawn by `pennant()`. `cSkin()` holds the colours: gold for an evolution, crimson for a mythic. The number badge is always drawn, on every device.

## Input

Every button in `btns` works with mouse, touch and keyboard. Arrows or WASD move the focus ring, Enter or Space presses, Escape goes back, pauses or resumes, and M toggles sound. Level up also takes 1 to 5 and R. T or Tab shows the stats panel during a run.

## Check a change

Look at 360×640, 390×844, 844×390, 768×1024 and 1440×860, in Classic and with an event live (`__dev.setEvLiveMockByKey('harvest')` in local dev). Then run `node tools/verify-all.mjs`.
