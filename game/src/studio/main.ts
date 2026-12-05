// Balance Studio: edit every number with derived values in view, simulate before playing,
// push to open games instantly, save to the content files, and publish live without a redeploy.
import "./style.css";
import { z } from "zod";
import { CONTENT_FILES, rawDefaults } from "../content/index.ts";
import { type Content, ContentSchema, contentHash, diffPatch, parseContent } from "../content/schema.ts";
import { type RunReport, type RunSpec, summarize, type BatchSummary } from "../sim/headless.ts";
import { api } from "./api.ts";
import { barChart, lineChart, SERIES } from "./charts.ts";
import { enemyHpAt, scalingSeries, ttk, weaponTable, xpSeries, xpSupply } from "./derived.ts";

type Raw = Record<string, unknown>;
type Path = (string | number)[];
const app = document.getElementById("app")!;
const DEV = import.meta.env.DEV;
const clone = <T,>(v: T): T => structuredClone(v);
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const pct = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
// sessionStorage can be missing or throw in sandboxed frames: remember view settings when it works.
const store = {
  get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* not kept */ } },
};
const num = (v: number) => (Math.abs(v) >= 100 ? Math.round(v).toString() : (Math.round(v * 100) / 100).toString());

// ---------- state ----------
let baseline: Raw = clone(rawDefaults) as Raw; // what is on disk (dev) or bundled (prod)
let draft: Raw = clone(baseline);
let valid: { ok: true; content: Content } | { ok: false; issues: string[] } = parseContent(draft);
let view = "weapons";
let selected: Record<string, string> = {};
let liveLink = true;
let gamesSeen = 0;
let sims: { draft?: BatchSummary; base?: BatchSummary; reports?: RunReport[]; running?: boolean; progress?: number } = {};

// ---------- schema descriptions (from the zod schema, so docs never drift) ----------
const jsonSchema = z.toJSONSchema(ContentSchema, { io: "input", unrepresentable: "any" }) as Raw;
function resolve(node: Raw | undefined): Raw | undefined {
  if (!node) return node;
  const ref = node.$ref as string | undefined;
  if (ref?.startsWith("#/$defs/")) return resolve((jsonSchema.$defs as Raw)[ref.slice(8)] as Raw);
  return node;
}
function schemaAt(path: Path): Raw | undefined {
  let n = resolve(jsonSchema);
  for (const k of path) {
    if (!n) return;
    if (typeof k === "number") n = resolve(n.items as Raw);
    else if ((n.properties as Raw)?.[k]) n = resolve((n.properties as Raw)[k] as Raw);
    else if (n.additionalProperties && typeof n.additionalProperties === "object") n = resolve(n.additionalProperties as Raw);
    else if (n.anyOf || n.oneOf) {
      const vs = ((n.anyOf ?? n.oneOf) as Raw[]).map(resolve).filter(Boolean) as Raw[];
      n = vs.map((v) => resolve((v.properties as Raw)?.[k] as Raw)).find(Boolean);
    } else return;
  }
  return n;
}
const describe = (path: Path) => (schemaAt(path)?.description as string | undefined) ?? "";

// ---------- path helpers ----------
const get = (o: unknown, p: Path): unknown => p.reduce<unknown>((a, k) => (a == null ? a : (a as Raw)[k as string]), o);
function set(o: Raw, p: Path, v: unknown): void {
  let a: Raw = o;
  for (let i = 0; i < p.length - 1; i++) a = a[p[i] as string] as Raw;
  a[p[p.length - 1] as string] = v;
}
const pathKey = (p: Path) => p.join("/");
const isScalar = (v: unknown) => v === null || ["number", "string", "boolean"].includes(typeof v);
const isPlain = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);

function changedPaths(): number {
  const d = diffPatch(baseline, draft);
  let n = 0;
  const walk = (v: unknown) => { if (isPlain(v)) Object.values(v).forEach(walk); else n++; };
  if (d !== undefined) walk(d);
  return n;
}

// ---------- game link ----------
let channel: BroadcastChannel | null = null;
try {
  channel = new BroadcastChannel("crown-balance");
} catch {
  channel = null;
}
channel?.addEventListener("message", (e: MessageEvent) => {
  const m = e.data as { type: string; ok?: boolean; issues?: string[] };
  if (m.type === "game-hello") { gamesSeen++; renderTop(); }
  if (m.type === "applied") toast(m.ok ? "Applied to open game" : "Game rejected the content");
});
channel?.postMessage({ type: "ping" });
let pushTimer = 0;
function pushToGames(): void {
  if (!channel || !valid.ok) return;
  channel.postMessage({ type: "content", raw: draft });
}

// ---------- editing ----------
function onEdit(): void {
  valid = parseContent(draft);
  renderTop();
  if (liveLink && valid.ok) { clearTimeout(pushTimer); pushTimer = window.setTimeout(pushToGames, 250); }
  if (["curves"].includes(view)) renderMain();
  else refreshDerived();
}

function parseInput(el: HTMLInputElement, old: unknown): unknown {
  if (el.type === "checkbox") return el.checked;
  if (typeof old === "number" || el.dataset.kind === "number") {
    const v = Number(el.value);
    return el.value.trim() === "" || Number.isNaN(v) ? old : v;
  }
  return el.value;
}

function cell(path: Path, v: unknown): string {
  const k = pathKey(path), was = get(baseline, path), changed = JSON.stringify(was) !== JSON.stringify(v);
  const cls = `cell${changed ? " changed" : ""}`;
  const title = esc((describe(path) ? describe(path) + "\n" : "") + (changed ? `was ${JSON.stringify(was)}` : ""));
  if (typeof v === "boolean") return `<input type="checkbox" class="${cls}" data-path="${esc(k)}" ${v ? "checked" : ""} title="${title}"/>`;
  if (typeof v === "number") return `<input class="${cls} n" data-kind="number" inputmode="decimal" data-path="${esc(k)}" value="${v}" title="${title}"/>`;
  if (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) return `<span class="sw" style="background:${v}"></span><input class="${cls} c" data-path="${esc(k)}" value="${esc(v)}" title="${title}"/>`;
  return `<input class="${cls}" data-path="${esc(k)}" value="${esc(v ?? "")}" title="${title}"/>`;
}

/** Nested objects shown in the row's detail panel rather than flattened into the main table. */
const DETAIL_ONLY = ["evolved"];
/** Columns: scalar keys plus one level of nested scalar objects ("behavior.range"). */
function columns(rows: unknown[]): string[] {
  const cols: string[] = [];
  const add = (c: string) => { if (!cols.includes(c)) cols.push(c); };
  for (const r of rows) if (isPlain(r)) for (const [k, v] of Object.entries(r)) {
    if (isScalar(v)) add(k);
    else if (isPlain(v) && !DETAIL_ONLY.includes(k) && Object.values(v).every(isScalar)) for (const kk of Object.keys(v)) add(`${k}.${kk}`);
  }
  return cols;
}
const colPath = (c: string): Path => c.split(".");

function table(base: Path, rows: [string | number, unknown][], opts: { selectable?: string; extraHead?: string[]; extra?: (key: string | number) => string[] } = {}): string {
  const cols = columns(rows.map((r) => r[1]));
  const head = `<tr><th></th>${cols.map((c) => `<th title="${esc(describe([...base, rows[0]?.[0] ?? 0, ...colPath(c)]))}">${esc(c)}</th>`).join("")}${(opts.extraHead ?? []).map((h) => `<th class="derived">${h}</th>`).join("")}</tr>`;
  const body = rows.map(([key, r]) => {
    const tds = cols.map((c) => {
      const p = [...base, key, ...colPath(c)], v = get(draft, p);
      return `<td>${v === undefined ? "" : cell(p, v)}</td>`;
    }).join("");
    const ex = (opts.extra?.(key) ?? []).map((x) => `<td class="derived">${x}</td>`).join("");
    const sel = opts.selectable && selected[opts.selectable] === key ? " sel" : "";
    return `<tr class="${sel}" ${opts.selectable ? `data-select="${esc(key)}"` : ""}><th>${esc(key)}</th>${tds}${ex}</tr>`;
  }).join("");
  return `<div class="tablewrap"><table class="grid">${head}${body}</table></div>`;
}

/** Any object: scalar fields as a form, nested objects/arrays as their own blocks. */
function block(path: Path, v: unknown, title?: string): string {
  if (Array.isArray(v)) {
    if (v.every(isScalar)) return `<div class="blk"><h4>${esc(title ?? path.at(-1))}</h4><div class="kv">${v.map((x, i) => `<label>${i}</label>${cell([...path, i], x)}`).join("")}</div></div>`;
    const simple = v.every((x) => isPlain(x) && Object.values(x).every((y) => isScalar(y) || (isPlain(y) && Object.values(y).every(isScalar))));
    if (simple) return `<div class="blk"><h4>${esc(title ?? path.at(-1))}</h4>${table(path, v.map((x, i) => [i, x]))}</div>`;
    return v.map((x, i) => block([...path, i], x, `${title ?? path.at(-1)} ${i + 1}`)).join("");
  }
  if (!isPlain(v)) return "";
  const scal = Object.entries(v).filter(([, x]) => isScalar(x));
  const nested = Object.entries(v).filter(([, x]) => !isScalar(x));
  const kv = scal.length ? `<div class="kv">${scal.map(([k, x]) => `<label title="${esc(describe([...path, k]))}">${esc(k)}<small>${esc(describe([...path, k]))}</small></label>${cell([...path, k], x)}`).join("")}</div>` : "";
  return `<div class="blk">${title ? `<h4>${esc(title)}</h4>` : ""}${kv}${nested.map(([k, x]) => block([...path, k], x, k)).join("")}</div>`;
}

// ---------- views ----------
const DATA_VIEWS = CONTENT_FILES as readonly string[];
const NAV: [string, string][] = [
  ["weapons", "Weapons"], ["passives", "Passives"], ["heroes", "Heroes"], ["enemies", "Enemies"], ["bosses", "Bosses"],
  ["stage", "Stage & waves"], ["player", "Player & drafts"], ["endless", "Endless"], ["meta", "Meta shop"],
  ["curves", "Curves"], ["simulate", "Simulate"], ["live", "Live config"], ["stats", "Player stats"], ["changes", "Changes"],
];

function shell(): void {
  app.innerHTML = `
    <header id="top"></header>
    <nav id="nav">${NAV.map(([k, l], i) => `${i === 9 ? '<div class="navh">Analyse</div>' : i === 11 ? '<div class="navh">Ship</div>' : i === 0 ? '<div class="navh">Data</div>' : ""}<button data-view="${k}">${l}</button>`).join("")}</nav>
    <main id="main"></main>`;
  app.querySelectorAll<HTMLButtonElement>("#nav button").forEach((b) => (b.onclick = () => { view = b.dataset.view!; renderMain(); }));
  app.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    if (!el.dataset.path) return;
    const p: Path = el.dataset.path.split("/").map((s) => (/^\d+$/.test(s) ? Number(s) : s));
    set(draft, p, parseInput(el, get(draft, p)));
    el.classList.toggle("changed", JSON.stringify(get(baseline, p)) !== JSON.stringify(get(draft, p)));
    onEdit();
  });
  app.addEventListener("click", (e) => {
    const tr = (e.target as HTMLElement).closest<HTMLElement>("[data-select]");
    if (tr && !(e.target as HTMLElement).matches("input")) { selected[view] = tr.dataset.select!; renderMain(); }
  });
}

function renderTop(): void {
  const n = changedPaths();
  const status = valid.ok ? `<span class="pill ok">Valid · ${contentHash(valid.content)}</span>` : `<span class="pill bad" title="${esc(valid.issues.join("\n"))}">${valid.issues.length} issue${valid.issues.length > 1 ? "s" : ""}</span>`;
  document.getElementById("top")!.innerHTML = `
    <b class="brand">Balance Studio</b>${status}
    <span class="pill">${n} change${n === 1 ? "" : "s"}</span>
    <label class="tog" title="Every valid edit is sent to open game tabs within 250 ms"><input type="checkbox" id="link" ${liveLink ? "checked" : ""}/> Live link to game ${gamesSeen ? `(${gamesSeen} seen)` : ""}</label>
    <span class="grow"></span>
    <a class="btn ghost" href="./index.html" ${DEV ? 'target="crown-game"' : ""}>Open game</a>
    ${DEV ? '<button class="btn" id="save" title="Write game/content/*.json">Save to files</button>' : ""}
    <button class="btn ghost" id="export">Export patch</button>
    <button class="btn ghost" id="revert" ${n ? "" : "disabled"}>Revert</button>
    ${!valid.ok ? `<div class="issues">${valid.issues.slice(0, 6).map((i) => `<div>${esc(i)}</div>`).join("")}</div>` : ""}`;
  (document.getElementById("link") as HTMLInputElement).onchange = (e) => { liveLink = (e.target as HTMLInputElement).checked; if (liveLink) pushToGames(); };
  document.getElementById("save")?.addEventListener("click", saveFiles);
  document.getElementById("export")!.onclick = () => {
    const patch = diffPatch(rawDefaults, draft) ?? {};
    const blob = new Blob([JSON.stringify(patch, null, 2)], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `balance-patch-${contentHash(draft)}.json` });
    a.click();
  };
  twoStep(document.getElementById("revert")!, () => { draft = clone(baseline); onEdit(); renderMain(); toast("Reverted to saved"); }, "Discard all edits?");
}

async function saveFiles(): Promise<void> {
  if (!valid.ok) return toast("Fix the issues before saving");
  const res = await fetch("/__studio/content", { method: "PUT", body: JSON.stringify(draft) });
  const body = await res.json().catch(() => ({ ok: false }));
  if (!res.ok || !body.ok) return toast("Save failed");
  baseline = clone(draft);
  toast(body.written.length ? `Saved ${body.written.join(", ")}` : "No file changes");
  renderTop();
  renderMain();
}

function renderMain(): void {
  app.querySelectorAll<HTMLButtonElement>("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
  const main = document.getElementById("main")!;
  if (DATA_VIEWS.includes(view)) main.innerHTML = dataView(view);
  else if (view === "curves") return curvesView(main);
  else if (view === "simulate") return simulateView(main);
  else if (view === "live") return void liveView(main);
  else if (view === "stats") return void statsView(main);
  else if (view === "changes") main.innerHTML = changesView();
  refreshDerived();
}

const RECORD_INTRO: Record<string, string> = {
  weapons: "Each row is a weapon; select one to edit its levels and evolution, with DPS per level beside them.",
  passives: "Passive items. Effects add per level (add) or multiply once per level (mul).",
  heroes: "Starting heroes. Effects apply at level 1 and stack with passives.",
  enemies: "Base stats at 0:00. HP, speed and damage then scale with the Stage curves.",
  bosses: "Timed bosses. Phases switch on HP share; attacks cycle in order.",
  endless: "Upgrades offered once the build is full. Past the soft cap each stack counts half.",
  meta: "Permanent shop upgrades bought with gold. Level n costs cost × n.",
  stage: "Spawn pacing, enemy scaling over time, pools and arena phases.",
  player: "Base stats, XP curve, draft weights and drops.",
};

function dataView(f: string): string {
  const v = draft[f];
  const intro = `<p class="intro">${RECORD_INTRO[f] ?? ""}</p>`;
  if (f === "stage" || f === "player") return `<h2>${NAV.find((n) => n[0] === f)![1]}</h2>${intro}${f === "stage" ? '<div class="cards2"><div><h4>Enemy scaling × over time</h4><div id="ch-scale"></div></div><div><h4>Spawns per second</h4><div id="ch-spawn"></div></div></div>' : '<div><h4>XP per level</h4><div id="ch-xp"></div></div>'}${block([f], v)}`;
  const rows = Object.entries(v as Raw);
  const sel = selected[f] ?? rows[0]?.[0];
  selected[f] = sel;
  const extra = f === "enemies" ? { extraHead: ["HP 5:00", "HP 10:00", "XP/HP"], extra: (k: string | number) => {
    if (!valid.ok || !valid.content.enemies[k]) return ["", "", ""];
    const c = valid.content;
    return [num(enemyHpAt(c, String(k), 300)), num(enemyHpAt(c, String(k), 600)), num(c.enemies[k].xp / c.enemies[k].hp)];
  } } : f === "bosses" ? { extraHead: ["arrives"], extra: (k: string | number) => [mmss(Number(get(draft, ["bosses", k, "spawnAt"])))] } : {};
  const row = (v as Raw)[sel];
  const nested = isPlain(row) ? Object.entries(row).filter(([k, x]) => !isScalar(x) && (DETAIL_ONLY.includes(k) || !(isPlain(x) && Object.values(x).every(isScalar)))) : [];
  const detail = sel ? `<section class="detail"><div class="dhead"><h3>${esc(sel)}</h3>
      <button class="btn ghost sm" data-dup="${esc(sel)}">Duplicate</button><button class="btn ghost sm" data-del="${esc(sel)}">Delete</button></div>
      ${f === "weapons" ? '<div class="cards2"><div><h4>Single-target DPS by level</h4><div id="ch-dps"></div></div><div id="dps-table"></div></div>' : ""}
      ${nested.map(([k, x]) => (f === "weapons" && k === "evolved" ? `<div class="blk"><h4>evolved (${esc(String(get(draft, [f, sel, "evolvedName"])))})</h4>${table([f, sel], [["evolved", x]])}</div>` : block([f, sel, k], x, k))).join("")}</section>` : "";
  setTimeout(() => {
    document.querySelector<HTMLButtonElement>("[data-dup]")?.addEventListener("click", () => {
      let n = 2;
      while ((draft[f] as Raw)[`${sel}-${n}`]) n++;
      const id = `${sel}-${n}`;
      (draft[f] as Raw)[id] = clone((draft[f] as Raw)[sel]);
      selected[f] = id;
      onEdit();
      renderMain();
    });
    const del = document.querySelector<HTMLButtonElement>("[data-del]");
    if (del) twoStep(del, () => {
      delete (draft[f] as Raw)[sel];
      selected[f] = Object.keys(draft[f] as Raw)[0];
      onEdit();
      renderMain();
    }, `Delete ${sel}?`);
  });
  return `<h2>${NAV.find((n) => n[0] === f)![1]}</h2>${intro}${table([f], rows, { selectable: f, ...extra })}${detail}`;
}

/** Charts and derived tables that depend on the current draft (re-run on every edit). */
function refreshDerived(): void {
  if (!valid.ok) return;
  const c = valid.content, b = parseContent(baseline);
  const bc = b.ok ? b.content : null;
  const pair = (name: string, d: [number, number][], bs?: [number, number][], color = SERIES[0]) =>
    bs && JSON.stringify(bs) !== JSON.stringify(d) ? [{ name: `${name} (saved)`, color, points: bs, dashed: true }, { name: `${name} (edit)`, color, points: d }] : [{ name, color, points: d }];
  const s = document.getElementById("ch-scale");
  if (s) {
    const d = scalingSeries(c), bs = bc ? scalingSeries(bc) : null;
    lineChart(s, [...pair("HP", d.hp, bs?.hp, SERIES[0]), ...pair("Speed", d.speed, bs?.speed, SERIES[1]), ...pair("Damage", d.damage, bs?.damage, SERIES[2])], { xLabel: "minute", yLabel: "× base", xFmt: (v) => `${v}` });
  }
  const sp = document.getElementById("ch-spawn");
  if (sp) lineChart(sp, pair("Spawns/s", scalingSeries(c).spawn, bc ? scalingSeries(bc).spawn : undefined), { xLabel: "minute", yLabel: "per s", markers: Object.values(c.bosses).map((B) => ({ x: B.spawnAt / 60, label: B.name.split(" ")[0] })) });
  const xp = document.getElementById("ch-xp");
  if (xp) lineChart(xp, pair("XP to next level", xpSeries(c).per, bc ? xpSeries(bc).per : undefined), { xLabel: "level", yLabel: "XP" });
  const dps = document.getElementById("ch-dps"), dt = document.getElementById("dps-table");
  const w = selected.weapons;
  if (dps && dt && w && c.weapons[w]) {
    const rows = weaponTable(c, w), brow = bc?.weapons[w] ? weaponTable(bc, w) : null;
    lineChart(dps, pair("DPS", rows.map((r, i) => [i + 1, r.dps]), brow?.map((r, i) => [i + 1, r.dps])), { xLabel: "level (6 = evolved)", yLabel: "dps" });
    dt.innerHTML = `<table class="grid ro"><tr><th>Level</th><th>DPS</th><th>Crowd DPS</th><th>Gain</th></tr>${rows.map((r) => `<tr><th>${r.level}</th><td>${num(r.dps)}</td><td>${num(r.crowd)}</td><td class="${r.gain > 0.5 || r.gain < 0 ? "warn" : ""}">${r.gain ? `${r.gain > 0 ? "+" : "−"}${pct(Math.abs(r.gain))}` : ""}</td></tr>`).join("")}</table>
      <p class="note">DPS before player stats. Flagged: a level that loses DPS, or gains over 50% (evolutions are meant to spike).</p>`;
  }
}

function curvesView(main: HTMLElement): void {
  if (!valid.ok) { main.innerHTML = '<p class="intro">Fix the issues to see curves.</p>'; return; }
  const c = valid.content;
  const minute = Number(store.get("ttkMin") ?? 8);
  const weapons = Object.keys(c.weapons), enemies = Object.keys(c.enemies);
  const t = (w: string, lv: number, e: string) => ttk(c, w, lv, e, minute * 60);
  const cellc = (s: number) => {
    const k = Math.max(0, Math.min(1, Math.log10(Math.max(0.05, s) / 0.05) / Math.log10(10 / 0.05)));
    return `background:rgba(51,140,237,${(0.08 + 0.75 * k).toFixed(2)})`;
  };
  main.innerHTML = `<h2>Curves</h2><p class="intro">How the run's numbers move together. Edits elsewhere redraw these.</p>
    <div class="cards2">
      <div><h4>Weapon DPS by level</h4><div id="c-dps"></div></div>
      <div><h4>XP supply vs XP needed</h4><div id="c-xp"></div><p class="note">Supply = spawns per minute × mean pool XP (if every spawn dies). Needed = XP for one level at the level you reach.</p></div>
    </div>
    <h4>Seconds to kill one enemy at minute <input id="ttkmin" class="cell n" style="width:52px" value="${minute}"/> (max-level weapon, no stats)</h4>
    <div class="tablewrap"><table class="grid ro heat"><tr><th></th>${enemies.map((e) => `<th>${e}</th>`).join("")}</tr>
    ${weapons.map((w) => `<tr><th>${w} L${c.weapons[w].levels.length}</th>${enemies.map((e) => { const s = t(w, c.weapons[w].levels.length, e); return `<td style="${cellc(s)}">${s < 10 ? s.toFixed(2) : Math.round(s)}s</td>`; }).join("")}</tr>
      <tr><th>${w} EVO</th>${enemies.map((e) => { const s = t(w, 99, e); return `<td style="${cellc(s)}">${s < 10 ? s.toFixed(2) : Math.round(s)}s</td>`; }).join("")}</tr>`).join("")}</table></div>
    <p class="note">Darker = slower kill. Boss HP for comparison: ${Object.values(c.bosses).map((B) => `${B.name} ${B.hp}`).join(" · ")}.</p>`;
  lineChart(document.getElementById("c-dps")!, weapons.map((w, i) => ({ name: c.weapons[w].name, color: SERIES[i % 8], points: weaponTable(c, w).map((r, k) => [k + 1, r.dps] as [number, number]) })), { xLabel: "level (6 = evolved)", yLabel: "dps", height: 240 });
  const need = xpSeries(c).per;
  lineChart(document.getElementById("c-xp")!, [{ name: "XP supply / min", color: SERIES[0], points: xpSupply(c) }, { name: "XP for level 5·min", color: SERIES[1], points: Array.from({ length: 16 }, (_, m) => [m, need[Math.min(need.length - 1, Math.max(0, m * 5))][1]] as [number, number]) }], { xLabel: "minute", height: 240 });
  (document.getElementById("ttkmin") as HTMLInputElement).onchange = (e) => { store.set("ttkMin", (e.target as HTMLInputElement).value); curvesView(main); };
}

// ---------- simulate ----------
const workers: Worker[] = [];
function pool(): Worker[] {
  if (!workers.length) for (let i = 0; i < Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)); i++)
    workers.push(new Worker(new URL("./sim.worker.ts", import.meta.url), { type: "module" }));
  return workers;
}
let jobId = 0;
function runBatch(raw: unknown, specs: RunSpec[], onProgress: (n: number) => void): Promise<RunReport[]> {
  const ws = pool(), id = ++jobId, out: RunReport[] = [];
  return new Promise((resolve, reject) => {
    let done = 0;
    ws.forEach((w, wi) => {
      const mine = specs.filter((_, i) => i % ws.length === wi);
      const h = (e: MessageEvent) => {
        if (e.data.id !== id) return;
        if (e.data.error) { w.removeEventListener("message", h); reject(new Error(e.data.error)); }
        else if (e.data.report) { out.push(e.data.report); onProgress(out.length); }
        else if (e.data.done) { w.removeEventListener("message", h); if (++done === ws.length) resolve(out); }
      };
      w.addEventListener("message", h);
      w.postMessage({ id, raw, specs: mine });
    });
  });
}

function simulateView(main: HTMLElement): void {
  const c = valid.ok ? valid.content : null;
  const heroes = Object.keys((draft.heroes as Raw) ?? {});
  const opts = JSON.parse(store.get("simOpts") ?? "null") ?? { runs: 48, heroes, policy: "greedy", skill: 1, compare: true };
  main.innerHTML = `<h2>Simulate</h2><p class="intro">Seeded bot runs in background workers. The same seeds run on the saved and the edited numbers, so differences come from your edit, not luck.</p>
    <div class="simctl">
      <label>Runs <input id="s-runs" class="cell n" value="${opts.runs}"/></label>
      <label>Bot picks <select id="s-pol"><option value="greedy">Greedy (evolve first)</option><option value="random">Random</option></select></label>
      <label>Dodge skill <input id="s-skill" class="cell n" value="${opts.skill}"/></label>
      <span class="heroes">${heroes.map((h) => `<label class="chk"><input type="checkbox" class="s-hero" value="${h}" ${opts.heroes.includes(h) ? "checked" : ""}/>${h}</label>`).join("")}</span>
      <label class="chk"><input type="checkbox" id="s-cmp" ${opts.compare ? "checked" : ""}/> Compare with saved</label>
      <button class="btn" id="s-go" ${c && !sims.running ? "" : "disabled"}>${sims.running ? `Running… ${sims.progress ?? 0}` : "Run"}</button>
    </div><div id="s-out"></div>`;
  (document.getElementById("s-pol") as HTMLSelectElement).value = opts.policy;
  document.getElementById("s-go")!.onclick = async () => {
    const o = {
      runs: Math.max(4, Math.min(1000, Number((document.getElementById("s-runs") as HTMLInputElement).value) || 48)),
      heroes: [...document.querySelectorAll<HTMLInputElement>(".s-hero:checked")].map((i) => i.value),
      policy: (document.getElementById("s-pol") as HTMLSelectElement).value,
      skill: Math.max(0, Math.min(1, Number((document.getElementById("s-skill") as HTMLInputElement).value) || 1)),
      compare: (document.getElementById("s-cmp") as HTMLInputElement).checked,
    };
    if (!o.heroes.length) return toast("Pick at least one hero");
    store.set("simOpts", JSON.stringify(o));
    const specs: RunSpec[] = Array.from({ length: o.runs }, (_, i) => ({ hero: o.heroes[i % o.heroes.length], seed: `studio-${i}`, bot: { policy: o.policy as "greedy", skill: o.skill } }));
    sims = { running: true, progress: 0 };
    simulateView(main);
    const total = o.compare ? o.runs * 2 : o.runs;
    const btn = () => document.getElementById("s-go");
    try {
      const t0 = performance.now();
      const reports = await runBatch(draft, specs, (n) => { sims.progress = n; const b = btn(); if (b) b.textContent = `Running… ${n}/${total}`; });
      const bossIds = Object.keys(valid.ok ? valid.content.bosses : {});
      sims.draft = summarize(reports, bossIds);
      sims.reports = reports;
      if (o.compare && JSON.stringify(baseline) !== JSON.stringify(draft)) {
        const base = await runBatch(baseline, specs, (n) => { const b = btn(); if (b) b.textContent = `Running… ${o.runs + n}/${total}`; });
        sims.base = summarize(base, bossIds);
      } else sims.base = undefined;
      toast(`${total} runs in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    } catch (e) {
      toast(String(e));
    }
    sims.running = false;
    if (view === "simulate") simulateView(main);
  };
  if (sims.draft) renderSimResults(document.getElementById("s-out")!, sims.draft, sims.base, c);
}

function renderSimResults(host: HTMLElement, d: BatchSummary, b: BatchSummary | undefined, c: Content | null): void {
  const delta = (x: number, y: number | undefined, fmt: (v: number) => string, goodUp = true) => {
    if (y === undefined) return "";
    const dd = x - y;
    if (Math.abs(dd) < 1e-9) return '<small class="d0">±0</small>';
    return `<small class="${(dd > 0) === goodUp ? "dup" : "ddown"}">${dd > 0 ? "+" : "−"}${fmt(Math.abs(dd))}</small>`;
  };
  const firstBoss = c ? Object.keys(c.bosses)[0] : "";
  const tile = (label: string, v: string, dl = "") => `<div class="tile"><span>${label}</span><b>${v}</b>${dl}</div>`;
  host.innerHTML = `
    <div class="tiles">
      ${tile("Win rate", pct(d.winRate), delta(d.winRate, b?.winRate, (v) => pct(v)))}
      ${tile("Median run", mmss(d.time.p50), delta(d.time.p50, b?.time.p50, mmss))}
      ${tile("Unluckiest 10%", mmss(d.time.p10), delta(d.time.p10, b?.time.p10, mmss))}
      ${tile(`Beat ${c?.bosses[firstBoss]?.name ?? "boss 1"}`, pct(d.bossReach[firstBoss] ?? 0), delta(d.bossReach[firstBoss] ?? 0, b?.bossReach[firstBoss], (v) => pct(v)))}
      ${tile("Sim speed", `${Math.round(d.msPerRun)} ms/run`)}
    </div>
    <div class="cards2">
      <div><h4>Share of runs still alive</h4><div id="r-surv"></div></div>
      <div><h4>Deaths by minute</h4><div id="r-death"></div></div>
      <div><h4>Median level by minute</h4><div id="r-lvl"></div></div>
      <div><h4>Bosses beaten (share of runs)</h4><div id="r-boss"></div></div>
    </div>
    <h4>Draft items</h4>
    <div class="tablewrap"><table class="grid ro" id="r-items"></table></div>
    <p class="note">Pick rate = picks ÷ times shown (1 in ${c?.player.draft.choices ?? 3} if indifferent). Win rate with/without compares runs that took the item at least once. With few runs, treat gaps under ~15 points as noise.</p>
    <h4>Damage share</h4><div id="r-dmg"></div>`;
  const maxMin = Math.ceil(Math.max(d.time.p90, b?.time.p90 ?? 0) / 60) + 1;
  const surv = (s: BatchSummary) => {
    const total = s.runs, deaths = s.deathMinute;
    let alive = total;
    const pts: [number, number][] = [[0, 1]];
    for (let m = 0; m <= maxMin; m++) { alive -= deaths[m] ?? 0; pts.push([m + 1, alive / total]); }
    return pts;
  };
  const series = (fn: (s: BatchSummary) => [number, number][]) => [...(b ? [{ name: "Saved", color: SERIES[0], points: fn(b), dashed: true }] : []), { name: b ? "Edited" : "Runs", color: b ? SERIES[1] : SERIES[0], points: fn(d) }];
  lineChart(document.getElementById("r-surv")!, series(surv), { xLabel: "minute", yFmt: (v) => pct(v), yMin: 0, yMax: 1 });
  const mins = Array.from({ length: maxMin + 1 }, (_, i) => i);
  barChart(document.getElementById("r-death")!, mins.map(String), [...(b ? [{ name: "Saved", color: SERIES[0], values: mins.map((m) => (b.deathMinute[m] ?? 0) / b.runs) }] : []), { name: b ? "Edited" : "Deaths", color: b ? SERIES[1] : SERIES[0], values: mins.map((m) => (d.deathMinute[m] ?? 0) / d.runs) }], { yFmt: (v) => pct(v), xLabel: "minute" });
  lineChart(document.getElementById("r-lvl")!, series((s) => Object.entries(s.levelAtMinute).map(([m, l]) => [Number(m), l])), { xLabel: "minute", yLabel: "level" });
  const bosses = c ? Object.keys(c.bosses) : [];
  barChart(document.getElementById("r-boss")!, bosses.map((k) => c!.bosses[k].name.split(" ")[0]), [...(b ? [{ name: "Saved", color: SERIES[0], values: bosses.map((k) => b.bossReach[k] ?? 0) }] : []), { name: b ? "Edited" : "Beaten", color: b ? SERIES[1] : SERIES[0], values: bosses.map((k) => d.bossReach[k] ?? 0) }], { yFmt: (v) => pct(v), yMax: 1 });
  const items = Object.entries(d.items).sort((x, y) => y[1].pickRate - x[1].pickRate);
  document.getElementById("r-items")!.innerHTML = `<tr><th>Item</th><th>Shown</th><th>Pick rate</th><th>Runs with</th><th>Win with</th><th>Win without</th><th>Gap</th></tr>` +
    items.map(([k, v]) => {
      const gap = v.winRateWith - v.winRateWithout;
      return `<tr><th>${esc(k)}</th><td>${v.offered}</td><td>${pct(v.pickRate)}${b?.items[k] ? delta(v.pickRate, b.items[k].pickRate, (x) => pct(x)) : ""}</td><td>${v.runsWith}</td><td>${pct(v.winRateWith)}</td><td>${pct(v.winRateWithout)}</td><td class="${Math.abs(gap) > 0.25 && v.runsWith >= 5 ? "warn" : ""}">${gap >= 0 ? "+" : ""}${pct(gap)}</td></tr>`;
    }).join("");
  const dmg = Object.entries(d.damageShare).sort((x, y) => y[1] - x[1]);
  barChart(document.getElementById("r-dmg")!, dmg.map(([k]) => k), [{ name: "Share of damage", color: SERIES[0], values: dmg.map(([, v]) => v) }], { yFmt: (v) => pct(v), height: 180 });
}

// ---------- live config ----------
async function liveView(main: HTMLElement): Promise<void> {
  const patch = diffPatch(rawDefaults, draft);
  main.innerHTML = `<h2>Live config</h2>
    <p class="intro">Publish numbers to every player without a redeploy. The game fetches <code>/api/balance</code> at boot, merges the patch over its bundled content and validates it; an invalid patch is ignored. Telemetry records the version each run used.</p>
    <div class="cards2"><div class="blk"><h4>Now live</h4><div id="lv-now">Loading…</div></div>
    <div class="blk"><h4>Publish this draft</h4>
      <p class="note">Patch = your draft minus this build's bundled numbers: ${patch ? `${Object.keys(patch as Raw).length} file(s) touched` : "no difference (publishing would reset to defaults)"}.</p>
      <input id="lv-note" class="cell wide" placeholder="Note, e.g. 'Bat Queen HP −15%, faster XP early'"/>
      <div class="row"><button class="btn" id="lv-pub" ${valid.ok ? "" : "disabled"}>Publish to players</button><button class="btn ghost" id="lv-off">Turn live config off</button></div>
      <details><summary>Show patch JSON</summary><pre>${esc(JSON.stringify(patch ?? {}, null, 2))}</pre></details></div></div>
    <h4>History</h4><div id="lv-hist" class="note">Sign in at <a href="/admin" target="_blank">/admin</a> (admin magic link) to see history and publish.</div>`;
  api.live().then((l) => {
    document.getElementById("lv-now")!.innerHTML = l.version ? `<b>#${l.version}</b> ${esc(l.note ?? "")}<br/><small>hash ${esc(l.hash ?? "")}</small> <button class="btn ghost sm" id="lv-load">Load into editor</button>` : "Bundled defaults (no live patch).";
    document.getElementById("lv-load")?.addEventListener("click", async () => {
      const { mergePatch } = await import("../content/schema.ts");
      draft = mergePatch(clone(rawDefaults) as Raw, l.patch);
      onEdit();
      toast(`Loaded live #${l.version} into the editor`);
    });
  }).catch((e) => (document.getElementById("lv-now")!.textContent = `Could not reach the API: ${e.message}`));
  const hist = async () => {
    try {
      const h = await api.history();
      document.getElementById("lv-hist")!.innerHTML = `<table class="grid ro"><tr><th>#</th><th>When</th><th>By</th><th>Note</th><th>Hash</th><th></th></tr>${h.configs.map((r) =>
        `<tr><th>${r.id}${r.active ? " ●" : ""}</th><td>${new Date(r.created_at).toLocaleString()}</td><td>${esc(r.published_by ?? "")}</td><td>${esc(r.note ?? "")}</td><td>${esc(r.hash ?? "")}</td><td>${r.active ? "live" : `<button class="btn ghost sm" data-act="${r.id}">Make live</button>`}</td></tr>`).join("")}</table>`;
      document.querySelectorAll<HTMLButtonElement>("[data-act]").forEach((b) => (b.onclick = async () => { await api.activate(Number(b.dataset.act)); toast(`#${b.dataset.act} is live`); liveView(main); }));
    } catch (e) {
      document.getElementById("lv-hist")!.innerHTML += `<br/><small>${esc((e as Error).message)}</small>`;
    }
  };
  void hist();
  twoStep(document.getElementById("lv-pub")!, async () => {
    const note = (document.getElementById("lv-note") as HTMLInputElement).value.trim();
    if (!note) return toast("Add a note so the history says what changed");
    try { const r = await api.publish(patch ?? {}, note, contentHash(draft)); toast(`Published #${r.id}`); liveView(main); } catch (e) { toast((e as Error).message); }
  }, "Publish to all players?");
  twoStep(document.getElementById("lv-off")!, async () => {
    try { await api.disable(); toast("Live config off"); liveView(main); } catch (e) { toast((e as Error).message); }
  }, "Back to bundled numbers?");
}

// ---------- real player stats ----------
async function statsView(main: HTMLElement): Promise<void> {
  const hours = Number(store.get("statsHours") ?? 168);
  main.innerHTML = `<h2>Player stats</h2><p class="intro">What real players did in the 3D client: the check on everything above. Needs an admin session (sign in at <a href="/admin" target="_blank">/admin</a>).</p>
    <div class="simctl"><label>Range <select id="st-h">${[24, 72, 168].map((h) => `<option value="${h}" ${h === hours ? "selected" : ""}>Last ${h} h</option>`).join("")}</select></label></div><div id="st-out" class="note">Loading…</div>`;
  (document.getElementById("st-h") as HTMLSelectElement).onchange = (e) => { store.set("statsHours", (e.target as HTMLSelectElement).value); statsView(main); };
  try {
    const s = await api.stats(hours);
    const out = document.getElementById("st-out")!;
    if (!s.runs) { out.textContent = "No 3D runs in this range yet."; return; }
    out.className = "";
    out.innerHTML = `<div class="tiles"><div class="tile"><span>Runs</span><b>${s.runs}</b></div><div class="tile"><span>Win rate</span><b>${pct(s.wins / s.runs)}</b></div>
      ${s.versions.map((v) => `<div class="tile"><span>Balance ${v.version ? `#${v.version}` : "default"}</span><b>${pct(v.win_rate)}</b><small>${v.runs} runs</small></div>`).join("")}</div>
      <div class="cards2"><div><h4>Deaths by minute</h4><div id="st-death"></div></div><div><h4>Death causes</h4><div id="st-cause"></div></div></div>
      <h4>Heroes</h4><table class="grid ro"><tr><th>Hero</th><th>Runs</th><th>Win rate</th><th>Median time</th></tr>${s.heroes.map((h) => `<tr><th>${esc(h.hero)}</th><td>${h.runs}</td><td>${pct(h.win_rate)}</td><td>${mmss(h.median_time)}</td></tr>`).join("")}</table>
      <h4>Draft items</h4><table class="grid ro"><tr><th>Item</th><th>Shown</th><th>Pick rate</th><th>Win with</th><th>Win without</th></tr>${s.items.map((i) => `<tr><th>${esc(i.key)}</th><td>${i.offered}</td><td>${pct(i.pick_rate)}</td><td>${pct(i.win_rate_with)}</td><td>${pct(i.win_rate_without)}</td></tr>`).join("")}</table>`;
    barChart(document.getElementById("st-death")!, s.death_minute.map((d) => String(d.minute)), [{ name: "Deaths", color: SERIES[0], values: s.death_minute.map((d) => d.runs) }], { xLabel: "minute" });
    barChart(document.getElementById("st-cause")!, s.causes.map((c) => c.cause), [{ name: "Runs", color: SERIES[0], values: s.causes.map((c) => c.runs) }]);
  } catch (e) {
    document.getElementById("st-out")!.textContent = `Could not load stats: ${(e as Error).message}`;
  }
}

function changesView(): string {
  const d = diffPatch(baseline, draft);
  const lines: string[] = [];
  const walk = (v: unknown, p: Path) => {
    if (isPlain(v) && isPlain(get(baseline, p)) && isPlain(get(draft, p))) { for (const [k, x] of Object.entries(v)) walk(x, [...p, k]); return; }
    lines.push(`<tr><th>${esc(p.join("."))}</th><td>${esc(JSON.stringify(get(baseline, p)) ?? "—")}</td><td>${esc(JSON.stringify(get(draft, p)) ?? "deleted")}</td></tr>`);
  };
  if (d !== undefined) walk(d, []);
  return `<h2>Changes</h2><p class="intro">Everything that differs from the saved files.</p>${lines.length ? `<table class="grid ro"><tr><th>Field</th><th>Saved</th><th>Edited</th></tr>${lines.join("")}</table>` : '<p class="note">No changes.</p>'}`;
}

/** In-page two-step confirm (the artifact sandbox ignores window.confirm/prompt): first click arms, second runs. */
function twoStep(btn: HTMLElement, run: () => void, armed = "Click again to confirm"): void {
  btn.onclick = () => {
    if (btn.dataset.armed) { delete btn.dataset.armed; run(); return; }
    const label = btn.textContent;
    btn.dataset.armed = "1";
    btn.textContent = armed;
    setTimeout(() => { if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = label; } }, 3000);
  };
}

function toast(text: string): void {
  const t = document.createElement("div");
  t.className = "toast";
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2800);
}

// ---------- boot ----------
async function boot(): Promise<void> {
  shell();
  if (DEV) {
    try {
      const res = await fetch("/__studio/content");
      if (res.ok) { baseline = await res.json(); draft = clone(baseline); valid = parseContent(draft); }
    } catch { /* fall back to bundled */ }
  }
  renderTop();
  renderMain();
}
void boot();
