// Studio ↔ API: live remote config (publish / history / rollback) and real-player balance stats.
// Same-origin /api with the admin session cookie (sign in at /admin first). In dev, Vite proxies /api.
export interface LiveConfig { id: number; patch: unknown; note: string | null; hash: string | null; published_by: string | null; created_at: string; active: boolean }
export interface BalanceStats {
  range: { from: string; to: string };
  runs: number; wins: number;
  versions: { version: number; runs: number; win_rate: number }[];
  heroes: { hero: string; runs: number; win_rate: number; median_time: number }[];
  death_minute: { minute: number; runs: number }[];
  causes: { cause: string; runs: number }[];
  items: { key: string; offered: number; picked_runs: number; runs_offered: number; pick_rate: number; win_rate_with: number; win_rate_without: number }[];
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { credentials: "include", ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
  return body as T;
}

export const api = {
  live: () => call<{ version: number; patch: unknown; note: string | null; hash: string | null }>("/api/balance"),
  history: () => call<{ configs: LiveConfig[] }>("/api/admin/balance"),
  publish: (patch: unknown, note: string, hash: string) => call<{ ok: true; id: number }>("/api/admin/balance", { method: "POST", body: JSON.stringify({ patch, note, hash }) }),
  activate: (id: number) => call<{ ok: true }>(`/api/admin/balance/${id}/activate`, { method: "POST" }),
  disable: () => call<{ ok: true }>("/api/admin/balance/off", { method: "POST" }),
  stats: (hours: number, version?: number) =>
    call<BalanceStats>(`/api/admin/balance/stats?hours=${hours}&client=three${version !== undefined ? `&version=${version}` : ""}`),
};
