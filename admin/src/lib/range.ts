import { TZ, dayLabel } from "./format";

// The dates the Harvest Moon range shows: from its first preview day to the day it closed (api/_src/events.ts).
export const EVENT = { id: "harvest-2026", name: "Harvest Moon", from: "2026-10-28", to: "2026-11-08" };

export type RangeKey = "24h" | "48h" | "72h" | "7" | "30" | "90" | "event";
export const RANGES: { value: RangeKey; label: string; name: string }[] = [
  { value: "24h", label: "24h", name: "24 hours" }, { value: "48h", label: "48h", name: "48 hours" }, { value: "72h", label: "72h", name: "72 hours" },
  { value: "7", label: "7d", name: "7 days" }, { value: "30", label: "30d", name: "30 days" }, { value: "90", label: "90d", name: "90 days" },
  { value: "event", label: EVENT.name, name: EVENT.name },
];
export const isRange = (k: string | null | undefined): k is RangeKey => RANGES.some((r) => r.value === k);
export const rangeName = (k: RangeKey) => RANGES.find((r) => r.value === k)!.name;

export const today = (now = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
export function addDays(day: string, n: number): string {
  const t = new Date(day + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

const hours = (k: RangeKey) => (k.endsWith("h") ? parseInt(k) : 0);
function dates(k: RangeKey, now?: number) {
  if (k === "event") return { from: EVENT.from, to: EVENT.to };
  const to = addDays(today(now), 1);
  return { from: addDays(to, -Number(k)), to };
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** API query for a range. Hour ranges roll with the clock on the API, day ranges are fixed dates (`to` is exclusive). */
export function rangeQuery(k: RangeKey, now?: number): string {
  if (hours(k)) return `hours=${hours(k)}`;
  const { from, to } = dates(k, now);
  return `from=${from}&to=${to}`;
}
/** API query for the same length of time right before it. */
export function previousQuery(k: RangeKey, now?: number): string {
  if (hours(k)) return `hours=${hours(k)}&ago=${hours(k)}`;
  const { from, to } = dates(k, now), n = daysBetween(from, to);
  return `from=${addDays(from, -n)}&to=${from}`;
}
export const dayQuery = (day: string) => `from=${day}&to=${addDays(day, 1)}`;

/** "Last 24 hours" or "Dec 24 to Dec 30" */
export function describe(k: RangeKey, now?: number): string {
  if (hours(k)) return `Last ${rangeName(k)}`;
  const { from, to } = dates(k, now);
  return `${dayLabel(from)} to ${dayLabel(addDays(to, -1))}`;
}
/** What the change next to a number is measured against. */
export const versus = (k: RangeKey) => (k === "event" ? "the 11 days before" : `the ${rangeName(k)} before`);
/** The last bucket is still filling up, except for the finished event. */
export const isOpen = (k: RangeKey) => k !== "event";
