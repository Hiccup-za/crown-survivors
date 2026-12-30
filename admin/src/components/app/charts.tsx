import { Area, AreaChart, AreaSparkline, Bar, BarChart, BarXAxis, ChartTooltip, FunnelChart, Grid, XAxis, YAxis } from "@bklit/ui";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { curveLinear } from "d3-shape";
import { compact, dayLabel, hourLabel, num, share } from "@/lib/format";
import { Legend } from "./ui";

export type Series = { key: string; label: string; color: string };
type Row = Record<string, number | string> & { day: string };

const MARGIN = { top: 12, right: 12, bottom: 28, left: 40 };
/** Fills its card: at least 14rem tall, taller when the card beside it is. */
const BOX = "h-full w-full";
/** No label at zero: it would sit on the first date. */
const tick = (v: number) => (v ? compact(v) : "");
/** Few buckets: slimmer bars instead of slabs. */
const gap = (n: number) => (n <= 14 ? 0.5 : 0.2);
const labelsOf = (rows: Row[], hourly: boolean) => rows.map((r) => (hourly ? hourLabel(r.day) : dayLabel(r.day)));

/**
 * The drawing as one named picture for a screen reader; the card's Table button holds the numbers.
 * `fit` says how many of the labels have room side by side at the width the chart has now.
 */
function Plot({ label, children }: { label: string; children: (fit: (labels: string[]) => number) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current!, seen = new ResizeObserver(() => setWidth(el.clientWidth));
    setWidth(el.clientWidth);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const fit = (labels: string[]) => Math.max(2, Math.floor((width - MARGIN.left - MARGIN.right) / (Math.max(...labels.map((l) => l.length)) * 6.6 + 10)));
  return <div ref={box} role="img" aria-label={label} className="relative min-h-56 min-w-0 flex-1"><div className="absolute inset-0">{width > 0 && children(fit)}</div></div>;
}

/** Players over time. */
export function LineOverTime({ rows, series, hourly, label }: { rows: Row[]; series: Series[]; hourly: boolean; label: string }) {
  const labels = labelsOf(rows, hourly), data = rows.map((r) => ({ ...r, date: new Date(hourly ? r.day : r.day + "T12:00:00Z") }));
  return (
    <>
      <Legend items={series} />
      <Plot label={label}>{(fit) => (
      <AreaChart data={data} margin={MARGIN} className={BOX} aspectRatio="auto" animationDuration={600}>
        <Grid horizontal numTicksRows={4} />
        {series.map((s, i) => (
          <Area key={s.key} dataKey={s.key} stroke={s.color} fill={s.color} fillOpacity={i ? 0 : 0.22} strokeWidth={2} curve={curveLinear} fadeEdges={false} />
        ))}
        <YAxis numTicks={4} formatValue={tick} />
        <XAxis tickMode="data" labels={labels} numTicks={Math.min(fit(labels), rows.length, 8)} />
        <ChartTooltip dateLabels={labels} rows={(p) => series.map((s) => ({ color: s.color, label: s.label, value: num(Number(p[s.key])) }))} />
      </AreaChart>
      )}</Plot>
    </>
  );
}

/** Stacked columns over time, one colour per mode. */
export function StackOverTime({ rows, series, hourly, label }: { rows: Row[]; series: Series[]; hourly: boolean; label: string }) {
  const labels = labelsOf(rows, hourly), data = rows.map((r, i) => ({ ...r, label: labels[i] }));
  return (
    <>
      <Legend items={series} />
      <Plot label={label}>{(fit) => (
      <BarChart data={data} xDataKey="label" stacked stackGap={2} barGap={gap(rows.length)} margin={MARGIN} className={BOX} aspectRatio="auto" animationDuration={600}>
        <Grid horizontal numTicksRows={4} />
        {series.map((s) => <Bar key={s.key} dataKey={s.key} fill={s.color} lineCap={3} />)}
        <YAxis numTicks={4} formatValue={tick} />
        <BarXAxis maxLabels={fit(labels)} />
        <ChartTooltip showDots={false} rows={(p) => [
          ...series.map((s) => ({ color: s.color, label: s.label, value: num(Number(p[s.key])) })),
          { color: "transparent", label: "Total", value: num(series.reduce((a, s) => a + Number(p[s.key]), 0)) },
        ]} />
      </BarChart>
      )}</Plot>
    </>
  );
}

/** How many players or deaths fall into each bucket. */
export function Histogram({ rows, label, unit, color = "var(--c-classic)" }: { rows: { label: string; n: number }[]; label: string; unit: string; color?: string }) {
  const total = rows.reduce((a, r) => a + r.n, 0);
  return (
    <Plot label={label}>{(fit) => (
    <BarChart data={rows} xDataKey="label" margin={MARGIN} className={BOX} aspectRatio="auto" barGap={rows.length > 12 ? 0.15 : 0.4} animationDuration={600}>
      <Grid horizontal numTicksRows={4} />
      <Bar dataKey="n" fill={color} lineCap={4} />
      <YAxis numTicks={4} formatValue={tick} />
      <BarXAxis maxLabels={fit(rows.map((r) => r.label))} />
      <ChartTooltip showDots={false} rows={(p) => [{ color, label: unit, value: `${num(Number(p.n))} · ${share(Number(p.n), total)}` }]} />
    </BarChart>
    )}</Plot>
  );
}

/** The steps as readable rows, each beside its own slice of the funnel. */
export function Funnel({ stages, label }: { stages: { stage: string; n: number }[]; label: string }) {
  const first = stages[0]?.n ?? 0;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_30%] gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]" style={{ height: stages.length * 60, gridTemplateRows: "minmax(0, 1fr)" }}>
      <ol className="grid" style={{ gridTemplateRows: `repeat(${stages.length}, 1fr)` }}>
        {stages.map((s, i) => (
          <li key={s.stage} className="flex items-center justify-between gap-3 border-b border-line text-[13px] last:border-0">
            <span>{s.stage}</span>
            <span className="shrink-0 text-right tabular"><b className="font-semibold">{num(s.n)}</b> <span className="text-muted">· {share(s.n, first)}</span>{i > 0 && <span className="block text-xs text-muted">{share(s.n, stages[i - 1].n)} of the step before</span>}</span>
          </li>
        ))}
      </ol>
      <div role="img" aria-label={label} className="relative min-w-0">
        <FunnelChart data={stages.map((s) => ({ label: s.stage, value: s.n, displayValue: num(s.n) }))} color="var(--c-halloween)" layers={2} orientation="vertical" showLabels={false} showValues={false} showPercentage={false} className="absolute inset-0" style={{ aspectRatio: "auto" }} />
      </div>
    </div>
  );
}

export const Spark = ({ values, color = "var(--c-classic)", label }: { values: number[]; color?: string; label: string }) =>
  values.length > 1 ? <AreaSparkline data={values.map((v) => ({ v }))} dataKey="v" height={36} color={color} fill="gradient" strokeWidth={2} yDomain={[0]} aria-label={label} interactive={false} /> : null;
