// Dev-only debug pane (backtick). Marks the run as debug so it never reaches saves or telemetry.
import { Pane } from "tweakpane";
import { spawnEnemy } from "../sim/combat.ts";
import { maybeSpawnBoss } from "../sim/bosses.ts";
import { F_ALIVE, F_BOSS } from "../sim/state.ts";
import { killEnemy } from "../sim/combat.ts";
import type { DevApi } from "./main.ts";

let pane: Pane | null = null;

export function toggleDevPanel(api: DevApi): void {
  if (pane) { pane.dispose(); pane = null; return; }
  pane = new Pane({ title: "Dev · Crown Survivors 3D" });
  const el = pane.element.parentElement as HTMLElement;
  Object.assign(el.style, { position: "fixed", top: "8px", right: "8px", width: "280px", zIndex: "10" });
  const mon = { fps: 0, drawCalls: 0, enemies: 0, shots: 0, t: 0, backend: api.backend() };
  const tick = setInterval(() => {
    const s = api.sim;
    mon.fps = Math.round(api.fps);
    mon.drawCalls = api.drawCalls;
    mon.enemies = s?.en.alive ?? 0;
    mon.shots = (s?.shots.length ?? 0) + (s?.eshots.length ?? 0);
    mon.t = Math.round(s?.t ?? 0);
  }, 250);
  pane.on("fold", () => {});
  const m = pane.addFolder({ title: "Monitor" });
  for (const k of Object.keys(mon) as (keyof typeof mon)[]) m.addBinding(mon, k, { readonly: true });
  const run = pane.addFolder({ title: "Run" });
  const flags = { god: false, timeScale: 1 };
  run.addBinding(flags, "god", { label: "god mode" }).on("change", (e) => { if (api.sim) { api.sim.godMode = e.value; api.markDebug(); } });
  run.addBinding(flags, "timeScale", { min: 0.1, max: 8, step: 0.1, label: "time scale" }).on("change", (e) => { api.timeScale = e.value; api.markDebug(); });
  run.addButton({ title: "Jump to next boss" }).on("click", () => {
    const s = api.sim;
    if (!s) return;
    api.markDebug();
    const keys = Object.keys(s.c.bosses), id = keys[s.bossIndex];
    if (!id) return;
    s.tick = Math.ceil(s.c.bosses[id].spawnAt * 60);
    s.t = s.tick / 60;
    maybeSpawnBoss(s);
  });
  run.addButton({ title: "+1 level" }).on("click", () => { if (api.sim) { api.sim.queue++; api.markDebug(); } });
  run.addButton({ title: "Kill all (not boss)" }).on("click", () => {
    const s = api.sim;
    if (!s) return;
    api.markDebug();
    for (let i = 0; i < s.en.hi; i++) if (s.en.flags[i] & F_ALIVE && !(s.en.flags[i] & F_BOSS)) killEnemy(s, i);
  });
  const spawn = pane.addFolder({ title: "Spawn" });
  const sp = { enemy: Object.keys(api.content().enemies)[0], count: 10, elite: false };
  spawn.addBinding(sp, "enemy", { options: Object.fromEntries(Object.keys(api.content().enemies).map((k) => [k, k])) });
  spawn.addBinding(sp, "count", { min: 1, max: 100, step: 1 });
  spawn.addBinding(sp, "elite");
  spawn.addButton({ title: "Spawn" }).on("click", () => {
    const s = api.sim;
    if (!s) return;
    api.markDebug();
    for (let i = 0; i < sp.count; i++) spawnEnemy(s, sp.enemy, sp.elite);
  });
  pane.on("change", () => {});
  const old = pane.dispose.bind(pane);
  pane.dispose = () => { clearInterval(tick); old(); };
}
