import { useSyncExternalStore } from "react";

// Views live in the hash, with their filters behind a "?", so any view can be shared or bookmarked:
// #live?range=30, #beta?range=7&v=9f702e15, #players?day=2026-12-30&q=ada, #player/user/<id>, #player/install/<id>
export type View = "live" | "beta" | "players" | "profile";
export type Route = { view: View; kind?: "user" | "install"; id?: string; params: URLSearchParams };

export function parseHash(hash: string): Route {
  const [path, query = ""] = hash.replace(/^#/, "").split("?"), params = new URLSearchParams(query);
  const m = path.match(/^player\/(user|install)\/([^/]+)$/);
  if (m) {
    try {
      return { view: "profile", kind: m[1] as "user" | "install", id: decodeURIComponent(m[2]), params };
    } catch {
      return { view: "players", params };
    }
  }
  return { view: path === "beta" || path === "players" ? path : "live", params };
}

export function toHash(view: Exclude<View, "profile">, params: Record<string, string | null | undefined> = {}): string {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])).toString();
  return `#${view}${q ? "?" + q : ""}`;
}
export const playerHash = (p: { user_id: string | null; install_id?: string | null }) =>
  p.user_id ? `#player/user/${encodeURIComponent(p.user_id)}` : `#player/install/${encodeURIComponent(p.install_id ?? "")}`;

const EVENTS = ["hashchange", "popstate", "cs-route"];
const subscribe = (f: () => void) => {
  EVENTS.forEach((e) => addEventListener(e, f));
  return () => EVENTS.forEach((e) => removeEventListener(e, f));
};
export function useRoute(): Route {
  return parseHash(useSyncExternalStore(subscribe, () => location.hash));
}
/** replace: no step in the browser's history, for typing and for corrections. */
export function go(hash: string, replace = false) {
  if (hash === location.hash) return;
  history[replace ? "replaceState" : "pushState"](null, "", hash);
  dispatchEvent(new Event("cs-route"));
}
