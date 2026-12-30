import { Children, type CSSProperties, type ReactNode, useState } from "react";
import SpotlightCard from "@/components/bits/SpotlightCard";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Tooltip } from "@/components/ui/tooltip";
import type { Delta } from "@/lib/delta";
import { cn } from "@/lib/utils";
import { DataTable } from "./table";

/** The same numbers as a chart, for reading them exactly. */
export type Sheet = { cols: string[]; rows: (string | number)[][] };

export function Card({ title, sub, action, sheet, wide, className, children }: {
  title: ReactNode; sub?: ReactNode; action?: ReactNode; sheet?: Sheet; wide?: boolean; className?: string; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className={cn("flex min-w-0 flex-col rounded-2xl border border-line bg-card p-4 sm:p-5", wide && "lg:col-span-2", className)}>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-48">
          <h3 className="text-[15px] font-semibold">{title}</h3>
          {sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}
        </div>
        <div className="flex items-center gap-2">
          {action}
          {!!sheet?.rows.length && <Button size="sm" variant="ghost" className="-mr-2" onClick={() => setOpen(true)} aria-label={`${typeof title === "string" ? title : "Chart"} as a table`}>Table</Button>}
        </div>
      </header>
      {children}
      {sheet && (
        <Dialog open={open} onOpenChange={setOpen} title={title}>
          <DataTable rows={sheet.rows} cols={sheet.cols.map((label, i) => ({ label, cell: (r: Sheet["rows"][number]) => r[i], text: !i }))} rowKey={(_, i) => i} />
        </Dialog>
      )}
    </section>
  );
}

const ARROW = { 1: "M4 10 8 5l4 5", 0: "M4 8h8", "-1": "M4 6l4 5 4-5" } as const;
/** good: which direction is the welcome one; "none" stays neutral. The arrow and the words carry it without colour. */
export function Change({ d, good = "up", versus }: { d: Delta | null; good?: "up" | "down" | "none"; versus: string }) {
  if (!d) return null;
  const tone = !d.dir || good === "none" ? "text-muted" : (d.dir > 0) === (good === "up") ? "text-good" : "text-bad";
  return (
    <Tooltip content={`Compared with ${versus}`}>
      <span className={cn("inline-flex cursor-default items-center gap-0.5 text-xs font-medium whitespace-nowrap", tone)}>
        <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true"><path d={ARROW[d.dir]} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        {d.text}
      </span>
    </Tooltip>
  );
}

const WHOLE: Intl.NumberFormatOptions = { maximumFractionDigits: 0 };
const PERCENT: Intl.NumberFormatOptions = { style: "percent", maximumFractionDigits: 0 };
/** A number that rolls to its new value; text (a duration, a compact total) is shown as is. */
export const Figure = ({ v, percent }: { v: number | string; percent?: boolean }) =>
  typeof v === "string" ? <>{v}</> : <NumberTicker value={percent ? v : Math.round(v)} format={percent ? PERCENT : WHOLE} locale="en-US" />;

export function Tile({ label, value, percent, note, change, spark }: { label: string; value: number | string; percent?: boolean; note?: ReactNode; change?: ReactNode; spark?: ReactNode }) {
  return (
    <SpotlightCard
      theme="dark" spotlightColor="rgba(255, 255, 255, 0.07)" spotlightSize={260} borderGlow={0.5} grain={0}
      className="min-w-0" style={{ padding: 0, borderRadius: 16, "--spotlight-card-surface": "var(--card)", "--spotlight-card-border": "var(--line)", "--spotlight-card-shadow": "none" } as CSSProperties}
    >
      <div className="flex h-full flex-col p-4">
        <div className="text-[13px] text-muted">{label}</div>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-[26px] leading-tight font-semibold tracking-tight" data-value><Figure v={value} percent={percent} /></span>
          {change}
        </div>
        {note && <div className="mt-0.5 text-xs text-muted">{note}</div>}
        {spark && <div className="mt-auto pt-3">{spark}</div>}
      </div>
    </SpotlightCard>
  );
}
export const Tiles = ({ children }: { children: ReactNode }) => <div className={cn("grid grid-cols-2 gap-3 md:grid-cols-4", Children.count(children) > 4 && "ultra:grid-cols-8")}>{children}</div>;

/** Smaller facts that support the tiles above them. */
export function Facts({ items }: { items: { label: string; value: ReactNode; note?: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-3 xl:grid-cols-6">
      {items.map((f) => (
        <div key={f.label} className="bg-card px-4 py-3">
          <dt className="text-xs text-muted">{f.label}</dt>
          <dd className="mt-0.5 font-semibold tabular">{f.value}</dd>
          {f.note && <dd className="text-xs text-muted">{f.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function Section({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-8 first:mt-0">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-lg font-bold tracking-tight">{title}</h2>
        {note && <p className="text-[13px] text-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}
export const Grid = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn("grid grid-cols-1 gap-4 lg:grid-cols-2 ultra:grid-cols-4", className)}>{children}</div>;

export const Swatch = ({ color }: { color: string }) => <i aria-hidden="true" className="inline-block size-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />;
export const Legend = ({ items }: { items: { label: string; color: string }[] }) => (
  <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">{items.map((i) => <li key={i.label} className="inline-flex items-center gap-1.5"><Swatch color={i.color} />{i.label}</li>)}</ul>
);
export const Nothing = ({ children = "Nothing in this range yet" }: { children?: ReactNode }) => <p className="grid min-h-32 flex-1 place-items-center px-4 text-center text-[13px] text-muted">{children}</p>;

export type Bar = { key: string; label: string; value: number; color?: string; right: string; note?: string };
/** Ranked rows: name, bar and numbers on one line each, so long names and small values stay readable on a phone. */
export function RankBars({ rows, label }: { rows: Bar[]; label: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ol className="flex flex-col gap-2.5" aria-label={label}>
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-[13px]"><span className="truncate">{r.label}</span><span className="shrink-0 text-muted tabular"><b className="font-medium text-ink">{r.right}</b>{r.note && ` · ${r.note}`}</span></div>
          <div className="mt-1 h-2 rounded-r-[4px] bg-subtle"><div className="h-full rounded-r-[4px] transition-[width] duration-500" style={{ width: `${Math.max(r.value ? 1 : 0, (r.value / max) * 100)}%`, background: r.color ?? "var(--c-classic)" }} /></div>
        </li>
      ))}
    </ol>
  );
}
