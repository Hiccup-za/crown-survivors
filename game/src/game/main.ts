// Crown Survivors 3D: boot, fixed-step loop, screens, live balance and dev hooks.
import "./style.css";
import { type Content, contentHash, parseContent } from "../content/schema.ts";
import { defaultContent } from "../content/index.ts";
import { loadLiveBalance, type LiveBalance } from "../net/remote.ts";
import { sendRun } from "../net/telemetry.ts";
import { View } from "../render/view.ts";
import { Rng } from "../sim/rng.ts";
import { botInput, botPick } from "../sim/bot.ts";
import { choose, reroll } from "../sim/draft.ts";
import { type Sim, TICK } from "../sim/state.ts";
import { newRun, step, swapContent } from "../sim/step.ts";
import { Hud } from "../ui/hud.ts";
import { Controls } from "./input.ts";
import { setMuted, sfx, unlockAudio } from "./sfx.ts";

const SAVE_KEY = "crownsurv3d_v1";
interface Save { hero: string; best: number; runs: number; wins: number; gold: number; sound: boolean; shake: boolean; meta: Record<string, number> }
const loadSave = (): Save => {
  const d: Save = { hero: "king-cube", best: 0, runs: 0, wins: 0, gold: 0, sound: true, shake: true, meta: {} };
  try { return { ...d, ...JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") }; } catch { return d; }
};
const save = loadSave();
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } };

const q = new URLSearchParams(location.search);
const DEV = import.meta.env.DEV || q.has("dev");
const AUTO = q.has("bot");

const canvas = document.getElementById("view") as HTMLCanvasElement;
const view = new View(canvas, document.getElementById("fx")!);
const hud = new Hud();
const controls = new Controls(canvas, (x, y) => view.screenToSim(x, y));

let live: LiveBalance = { content: defaultContent, version: 0, hash: contentHash(defaultContent), note: null };
let content: Content = defaultContent;
let devEdited = false;
let sim: Sim | null = null;
let state: "title" | "run" | "draft" | "paused" | "over" = "title";
let acc = 0;
let timeScale = q.has("speed") ? Number(q.get("speed")) || 1 : 1;
let debugRun = false;
const botRng = new Rng(1234);

const info = () =>
  `${view.backend || "…"} · balance ${devEdited ? "studio edit" : live.version ? `live #${live.version}` : "default"} ${contentHash(content)}`;

function resize() {
  view.resize(innerWidth, innerHeight);
}
addEventListener("resize", resize);

function showTitle() {
  state = "title";
  sim = null;
  demo = null;
  hud.show(false);
  controls.enabled = false;
  hud.title(content, save.hero, { time: save.best, runs: save.runs, wins: save.wins }, { sound: save.sound, shake: save.shake }, info(), {
    play: (h) => startRun(h),
    select: (h) => { save.hero = h; persist(); sfx.click(); view.setContent(content, h); showTitle(); },
    toggle: (k, v) => { save[k] = v; persist(); setMuted(!save.sound); view.shakeEnabled = save.shake; },
    studio: DEV || import.meta.env.VITE_STUDIO === "1" ? () => location.assign(new URL("studio.html", location.href).toString()) : undefined,
  });
}

function startRun(hero: string) {
  unlockAudio();
  const seed = q.has("seed") ? Number(q.get("seed")) >>> 0 : (Math.random() * 2 ** 32) >>> 0;
  sim = newRun(content, { hero, seed, meta: save.meta });
  debugRun = false;
  view.setContent(content, hero);
  hud.clear();
  hud.show(true);
  controls.enabled = true;
  acc = 0;
  state = "run";
  save.runs++;
  persist();
  (window as unknown as { __cs: unknown }).__cs = { sim, view, choose: (i: number) => pick(i), setTimeScale: (s: number) => (timeScale = s) };
}

function pick(i: number) {
  if (!sim || state !== "draft") return;
  if (choose(sim, i)) {
    sfx.pick();
    hud.clear();
    state = "run";
  }
}

function openDraftUi() {
  if (!sim?.draft) return;
  state = "draft";
  sfx.level();
  if (AUTO) return;
  hud.draft(sim, { pick, reroll: () => { if (sim && reroll(sim)) { sfx.click(); openDraftUi(); } } });
}

function finish() {
  if (!sim?.over) return;
  state = "over";
  controls.enabled = false;
  const o = sim.over;
  o.win ? sfx.win() : sfx.die();
  if (!debugRun) {
    save.best = Math.max(save.best, Math.floor(o.time));
    if (o.win) save.wins++;
    save.gold += o.gold;
    persist();
  }
  void sendRun(sim, live, debugRun || sim.godMode);
  hud.gameOver(sim, info(), { again: () => startRun(sim!.hero), title: showTitle });
  if (AUTO) setTimeout(() => startRun(sim!.hero), 3000);
}

function pause(on: boolean) {
  if (!sim) return;
  if (on && state === "run") {
    state = "paused";
    hud.pause(info(), { resume: () => pause(false), quit: () => { if (sim) { sim.over = { win: false, time: sim.t, kills: sim.kills, level: sim.level, gold: 0, bosses: sim.bossesDown, cause: null, hero: sim.hero }; } debugRun = true; finish(); } });
  } else if (!on && state === "paused") {
    hud.clear();
    state = "run";
  }
}
document.querySelector<HTMLButtonElement>(".pausebtn")!.onclick = () => pause(true);
addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if ((k === "p" || k === "escape") && !e.repeat) pause(state === "run");
  if (state === "draft" && sim?.draft && !e.repeat) {
    const i = Number(e.key) - 1;
    if (i >= 0 && i < sim.draft.cards.length) pick(i);
    else if (k === "r" && reroll(sim)) { sfx.click(); openDraftUi(); }
  }
  if (k === "`" && DEV) void import("./devpanel.ts").then((m) => m.toggleDevPanel(api));
});
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(true); });

function handleEvents(s: Sim) {
  view.consume(s.events);
  for (const e of s.events) {
    switch (e.t) {
      case "banner": hud.banner(e.text, e.color); break;
      case "hit": sfx.hit(); break;
      case "kill": e.boss ? sfx.boom() : sfx.kill(); break;
      case "hurt": sfx.hurt(); break;
      case "boss": sfx.boss(); break;
      case "pickup": if (e.kind === "xp") sfx.gem(); else if (e.kind === "gold") sfx.gold(); break;
      case "zap": sfx.zap(); break;
      case "boom": sfx.boom(); break;
    }
  }
  s.events.length = 0;
}

let lastNow = performance.now();
let demo: Sim | null = null;
let demoAcc = 0;
let fps = 60;
view.ready.then(() => {
  resize();
  view.setContent(content, save.hero);
  setMuted(!save.sound);
  view.shakeEnabled = save.shake;
  showTitle();
  if (AUTO) startRun(q.get("hero") ?? save.hero);
  view.renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastNow) / 1000);
    lastNow = now;
    fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;
    if (sim) {
      if (state === "run") {
        acc += dt * timeScale;
        let n = 0;
        while (acc >= TICK && n < 8 * Math.max(1, timeScale)) {
          const input = AUTO ? botInput(sim, botRng) : controls.read(sim.player.x, sim.player.y);
          step(sim, input);
          handleEvents(sim);
          acc -= TICK;
          n++;
          if (sim.draft) { acc = 0; openDraftUi(); break; }
          if (sim.over) { finish(); break; }
        }
      } else if (state === "draft" && AUTO && sim.draft) pick(botPick(sim, botRng, { policy: "greedy" }));
      view.render(sim, state === "run" ? Math.min(1, acc / TICK) : 1, dt);
      hud.update(sim, dt);
    } else {
      // Title screen: a bot plays a muted demo run behind the menu.
      if (!demo || demo.over || demo.hero !== save.hero) demo = newRun(content, { hero: save.hero, seed: (Math.random() * 2 ** 32) >>> 0 });
      demoAcc += dt;
      while (demoAcc >= TICK) {
        if (demo.draft) choose(demo, botPick(demo, botRng, { policy: "greedy" }));
        step(demo, botInput(demo, botRng));
        view.consume(demo.events);
        demo.events.length = 0;
        demoAcc -= TICK;
      }
      view.render(demo, demoAcc / TICK, dt);
    }
  });
}).catch((e) => {
  // No WebGPU and no WebGL 2 (or the browser blocked them): say so instead of a blank screen.
  console.error(e);
  document.getElementById("screen")!.innerHTML =
    '<div class="panel title"><h1 style="font-size:40px">CROWN SURVIVORS</h1><p>This browser could not start 3D graphics (WebGPU or WebGL 2).</p><p class="meta-line">Try a current Chrome, Edge, Safari or Firefox with hardware acceleration on.</p></div>';
});

// ---- Live balance: remote config at boot, Balance Studio edits over a BroadcastChannel in dev ----
void loadLiveBalance(defaultContent).then((lb) => {
  live = lb;
  if (!devEdited && lb.version) {
    content = lb.content;
    if (state === "title") { view.setContent(content, save.hero); showTitle(); }
  }
});

function applyContent(raw: unknown, source: string): string[] | null {
  const r = parseContent(raw);
  if (!r.ok) return r.issues;
  content = r.content;
  devEdited = true;
  if (sim && state !== "over") swapContent(sim, content);
  view.setContent(content, sim?.hero ?? save.hero);
  demo = null;
  hud.toast(`Balance updated from ${source} · ${contentHash(content)}`);
  if (state === "title") showTitle();
  return null;
}

let channel: BroadcastChannel | null = null;
try {
  channel = new BroadcastChannel("crown-balance");
} catch {
  channel = null; // sandboxed frames may refuse it; live link is a dev convenience
}
channel?.addEventListener("message", (e: MessageEvent) => {
  const m = e.data as { type: string; raw?: unknown };
  if (m.type === "content") {
    const issues = applyContent(m.raw, "Studio");
    channel.postMessage({ type: "applied", ok: !issues, issues, hash: contentHash(content) });
  } else if (m.type === "ping") channel.postMessage({ type: "game-hello", hash: contentHash(content), running: !!sim && state !== "over", t: sim?.t ?? 0 });
});
channel?.postMessage({ type: "game-hello", hash: contentHash(content) });

if (import.meta.hot) {
  // Editing game/content/*.json on disk (or saving from Studio) hot-applies without a reload.
  import.meta.hot.accept("../content/index.ts", (mod) => {
    if (mod) applyContent((mod as unknown as { rawDefaults: unknown }).rawDefaults, "content files");
  });
}

const api = {
  get sim() { return sim; },
  get fps() { return fps; },
  get drawCalls() { return view.drawCalls(); },
  get timeScale() { return timeScale; },
  set timeScale(v: number) { timeScale = v; },
  markDebug() { debugRun = true; },
  backend: () => view.backend,
  content: () => content,
};
export type DevApi = typeof api;
