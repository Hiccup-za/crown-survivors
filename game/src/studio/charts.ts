// Small SVG charts for Balance Studio: line (with crosshair tooltip) and grouped bars (with per-bar tooltip).
// Dark surface palette from the dataviz reference (categorical dark steps, fixed order).
export const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"];

export interface LineSeries { name: string; color: string; points: [number, number][]; dashed?: boolean }
export interface ChartOpts { height?: number; xLabel?: string; yLabel?: string; xFmt?: (v: number) => string; yFmt?: (v: number) => string; yMin?: number; yMax?: number; markers?: { x: number; label: string }[] }

const NS = "http://www.w3.org/2000/svg";
const el = (tag: string, attrs: Record<string, string | number>, parent?: Element) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.appendChild(e);
  return e;
};
const niceTicks = (lo: number, hi: number, n = 5) => {
  const span = hi - lo || 1, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) ?? mag * 10;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
};
const fmt = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : Math.abs(v) < 10 && v % 1 ? v.toFixed(2) : String(Math.round(v * 10) / 10));

function frame(host: HTMLElement, o: ChartOpts) {
  host.innerHTML = "";
  host.classList.add("chart");
  const W = Math.max(280, host.clientWidth || 560), H = o.height ?? 220, m = { l: 46, r: 14, t: o.yLabel ? 22 : 10, b: 34 };
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", height: H, role: "img" }, host) as SVGSVGElement;
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.hidden = true;
  host.appendChild(tip);
  return { svg, tip, W, H, m, iw: W - m.l - m.r, ih: H - m.t - m.b };
}

function axes(f: ReturnType<typeof frame>, xs: number[], ys: number[], o: ChartOpts) {
  const { svg, m, iw, ih } = f;
  const g = el("g", { class: "axes" }, svg);
  for (const y of ys) {
    const py = m.t + ih - ((y - ys[0]) / (ys[ys.length - 1] - ys[0] || 1)) * ih;
    el("line", { x1: m.l, x2: m.l + iw, y1: py, y2: py, class: "grid" }, g);
    el("text", { x: m.l - 6, y: py + 4, "text-anchor": "end", class: "tick" }, g).textContent = (o.yFmt ?? fmt)(y);
  }
  for (const x of xs) {
    const px = m.l + ((x - xs[0]) / (xs[xs.length - 1] - xs[0] || 1)) * iw;
    el("text", { x: px, y: m.t + ih + 16, "text-anchor": "middle", class: "tick" }, g).textContent = (o.xFmt ?? fmt)(x);
  }
  if (o.xLabel) el("text", { x: m.l + iw / 2, y: f.H - 2, "text-anchor": "middle", class: "label" }, g).textContent = o.xLabel;
  if (o.yLabel) el("text", { x: 4, y: 4, class: "label", "dominant-baseline": "hanging" }, g).textContent = o.yLabel;
}

function legend(host: HTMLElement, items: { name: string; color: string; dashed?: boolean }[]) {
  if (items.length < 2) return;
  const lg = document.createElement("div");
  lg.className = "legend";
  lg.innerHTML = items.map((s) => `<span><i style="background:${s.color};${s.dashed ? "opacity:.55" : ""}"></i>${s.name}</span>`).join("");
  host.prepend(lg);
}

export function lineChart(host: HTMLElement, series: LineSeries[], o: ChartOpts = {}): void {
  const f = frame(host, o);
  const all = series.flatMap((s) => s.points);
  if (!all.length) { host.innerHTML = '<div class="empty">No data</div>'; return; }
  const xMin = Math.min(...all.map((p) => p[0])), xMax = Math.max(...all.map((p) => p[0]));
  const yMin = o.yMin ?? Math.min(0, ...all.map((p) => p[1])), yMax = o.yMax ?? Math.max(...all.map((p) => p[1])) * 1.05;
  const yt = niceTicks(yMin, yMax), xt = niceTicks(xMin, xMax, 7);
  const y0 = yt[0], y1 = Math.max(yt[yt.length - 1], yMax);
  const X = (x: number) => f.m.l + ((x - xt[0]) / (xt[xt.length - 1] - xt[0] || 1)) * f.iw;
  const Y = (y: number) => f.m.t + f.ih - ((y - y0) / (y1 - y0 || 1)) * f.ih;
  axes(f, xt, yt.length > 1 ? yt : [y0, y1], o);
  for (const mk of o.markers ?? []) {
    el("line", { x1: X(mk.x), x2: X(mk.x), y1: f.m.t, y2: f.m.t + f.ih, class: "marker" }, f.svg);
    el("text", { x: X(mk.x) + 3, y: f.m.t + 10, class: "tick" }, f.svg).textContent = mk.label;
  }
  for (const s of series) {
    if (!s.points.length) continue;
    const d = s.points.map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join("");
    el("path", { d, fill: "none", stroke: s.color, "stroke-width": 2, "stroke-dasharray": s.dashed ? "5 4" : "", "stroke-linejoin": "round", "stroke-linecap": "round" }, f.svg);
  }
  legend(host, series);
  const cross = el("line", { y1: f.m.t, y2: f.m.t + f.ih, class: "cross", visibility: "hidden" }, f.svg);
  const dots = series.map((s) => el("circle", { r: 4, fill: s.color, stroke: "#191919", "stroke-width": 2, visibility: "hidden" }, f.svg));
  const hit = el("rect", { x: f.m.l, y: f.m.t, width: f.iw, height: f.ih, fill: "transparent" }, f.svg);
  hit.addEventListener("pointermove", (ev) => {
    const r = f.svg.getBoundingClientRect(), sx = ((ev as PointerEvent).clientX - r.left) * (f.W / r.width);
    const xv = xt[0] + ((sx - f.m.l) / f.iw) * (xt[xt.length - 1] - xt[0]);
    const rows: string[] = [];
    let px = 0;
    series.forEach((s, i) => {
      if (!s.points.length) return;
      let best = s.points[0];
      for (const p of s.points) if (Math.abs(p[0] - xv) < Math.abs(best[0] - xv)) best = p;
      px = X(best[0]);
      dots[i].setAttribute("cx", String(px));
      dots[i].setAttribute("cy", String(Y(best[1])));
      dots[i].setAttribute("visibility", "visible");
      rows.push(`<div><i style="background:${s.color}"></i>${s.name}<b>${(o.yFmt ?? fmt)(best[1])}</b></div>`);
    });
    cross.setAttribute("x1", String(px));
    cross.setAttribute("x2", String(px));
    cross.setAttribute("visibility", "visible");
    f.tip.innerHTML = `<div class="th">${o.xLabel ?? "x"} ${(o.xFmt ?? fmt)(xv)}</div>${rows.join("")}`;
    f.tip.hidden = false;
    f.tip.style.left = `${Math.min(r.width - 170, (px / f.W) * r.width + 12)}px`;
    f.tip.style.top = "8px";
  });
  hit.addEventListener("pointerleave", () => { f.tip.hidden = true; cross.setAttribute("visibility", "hidden"); dots.forEach((d) => d.setAttribute("visibility", "hidden")); });
}

export interface BarSeries { name: string; color: string; values: number[] }
export function barChart(host: HTMLElement, cats: string[], series: BarSeries[], o: ChartOpts = {}): void {
  const f = frame(host, o);
  if (!cats.length) { host.innerHTML = '<div class="empty">No data</div>'; return; }
  const yMax = o.yMax ?? Math.max(1e-9, ...series.flatMap((s) => s.values)) * 1.08;
  const yt = niceTicks(0, yMax);
  const top = Math.max(yt[yt.length - 1], yMax);
  axes(f, [], yt, { ...o, xLabel: o.xLabel });
  const bw = f.iw / cats.length, inner = Math.max(2, (bw - 6) / series.length - 2);
  cats.forEach((c, ci) => {
    const cx = f.m.l + ci * bw;
    if (cats.length <= 24 || ci % Math.ceil(cats.length / 24) === 0)
      el("text", { x: cx + bw / 2, y: f.m.t + f.ih + 16, "text-anchor": "middle", class: "tick" }, f.svg).textContent = c;
    series.forEach((s, si) => {
      const v = s.values[ci] ?? 0, h = (v / top) * f.ih;
      const x = cx + 3 + si * (inner + 2);
      const bar = el("path", { d: roundTop(x, f.m.t + f.ih - h, inner, h), fill: s.color }, f.svg);
      bar.addEventListener("pointerenter", () => {
        f.tip.innerHTML = `<div class="th">${c}</div><div><i style="background:${s.color}"></i>${s.name}<b>${(o.yFmt ?? fmt)(v)}</b></div>`;
        f.tip.hidden = false;
        const r = f.svg.getBoundingClientRect();
        f.tip.style.left = `${Math.min(r.width - 170, (x / f.W) * r.width + 10)}px`;
        f.tip.style.top = "8px";
      });
      bar.addEventListener("pointerleave", () => (f.tip.hidden = true));
    });
  });
  legend(host, series);
}
function roundTop(x: number, y: number, w: number, h: number): string {
  if (h <= 0) return "";
  const r = Math.min(4, w / 2, h);
  return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`;
}
