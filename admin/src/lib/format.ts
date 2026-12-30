// Numbers, times and dates as the dashboard shows them. Days are the game's days (SAST), like the API's.
export const TZ = "Africa/Johannesburg";

export const num = (n: number) => Math.round(n).toLocaleString("en-US");

/** 9,800 / 12.3K / 4.6M */
export function compact(n: number): string {
  const a = Math.abs(n), trim = (s: string) => s.replace(/\.0$/, "");
  if (a >= 1e6) return trim((n / 1e6).toFixed(a >= 1e7 ? 0 : 1)) + "M";
  if (a >= 1e4) return trim((n / 1e3).toFixed(a >= 1e5 ? 0 : 1)) + "K";
  return num(n);
}

/** Share of 1 as a percentage; one decimal below 10% so small shares do not all read 0%. */
export const pct = (x: number) => (x * 100).toFixed(x > 0 && x < 0.1 ? 1 : 0) + "%";
/** a / b as a percentage, 0% when nothing to divide by. */
export const share = (a: number, b: number) => pct(b ? a / b : 0);

export function dur(s: number): string {
  s = Math.round(s);
  const m = Math.floor(s / 60);
  return m ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
}

export const dayLabel = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const hourLabel = (t: string) => new Date(t).toLocaleString("en-US", { weekday: "short", hour: "numeric", timeZone: TZ });
export const dayTime = (t: string) => new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
export const clock = (t: string) => new Date(t).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });

export function ago(t: string, now = Date.now()): string {
  const s = (now - Date.parse(t)) / 1000;
  return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m ago` : s < 86_400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86_400)}d ago`;
}

export const plural = (n: number, one: string, many = one + "s") => `${num(n)} ${n === 1 ? one : many}`;
