import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

export type Reply<T> = { status: number; data: T | null; error: string };

/** Better Auth's session is a first-party cookie, so every call carries it. status 0: no answer. */
export async function request<T>(path: string, body?: unknown): Promise<Reply<T>> {
  const init: RequestInit = { credentials: "include" };
  if (body !== undefined) Object.assign(init, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  try {
    const r = await fetch("/api" + path, init), data = await r.json().catch(() => null);
    return { status: r.status, data: r.ok ? data : null, error: data?.error ?? "" };
  } catch {
    return { status: 0, data: null, error: "" };
  }
}

// ---- who may look: every admin call answers 401 (signed out) or 403 (not an admin) ----
export type Access = "checking" | "ok" | "signed-out" | "denied";
let access: Access = "checking";
const watchers = new Set<() => void>();
const watch = (f: () => void) => (watchers.add(f), () => void watchers.delete(f));
export function setAccess(a: Access) {
  if (a === "signed-out") seen.clear();
  if (a !== access) ((access = a), watchers.forEach((f) => f()));
}
export const useAccess = () => useSyncExternalStore(watch, () => access);

// ---- queries: the last answer stays on screen while a new one loads ----
const seen = new Map<string, unknown>();
const refreshers = new Set<() => void>();
let fetchedAt = Date.now();
export const refreshAll = () => refreshers.forEach((f) => f());
/** Back on the tab after a while: bring the numbers up to date. */
addEventListener("focus", () => {
  if (Date.now() - fetchedAt > 60_000) refreshAll();
});

export type Query<T> = { data: T | null; /** false while the answer on screen is still the one for the range before */ current: boolean; loading: boolean; failed: Reply<T> | null; retry: () => void };

export function useQuery<T>(path: string | null): Query<T> {
  const [state, setState] = useState<{ data: T | null; of: string | null; loading: boolean; failed: Reply<T> | null }>(() => ({ data: (path && (seen.get(path) as T)) || null, of: path, loading: !!path, failed: null }));
  const latest = useRef(0);
  const load = useCallback(() => {
    if (!path) return;
    const id = ++latest.current, cached = seen.get(path) as T | undefined;
    setState((s) => ({ data: cached ?? s.data, of: cached ? path : s.of, loading: true, failed: null }));
    void request<T>(path).then((r) => {
      if (id !== latest.current) return; // a newer range, search or view took over
      if (r.status === 401) return setAccess("signed-out");
      if (r.status === 403) return setAccess("denied");
      fetchedAt = Date.now();
      if (r.data) (seen.set(path, r.data), setState({ data: r.data, of: path, loading: false, failed: null }));
      else setState((s) => ({ ...s, loading: false, failed: r }));
    });
  }, [path]);
  useEffect(() => {
    load();
    refreshers.add(load);
    return () => {
      latest.current++;
      refreshers.delete(load);
    };
  }, [load]);
  return { data: state.data, current: state.of === path, loading: state.loading, failed: state.failed, retry: load };
}
