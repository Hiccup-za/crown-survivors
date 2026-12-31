// Runs the beta's own script (beta/index.html) in a node:vm context, with no browser, network or drawing.
// Not a test file itself; beta-pacing.test.ts uses it.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../../beta/index.html", import.meta.url), "utf8");
const main = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes("// ===== update ====="));
const END = /\}\)\(\);\s*$/;
if (!main || !END.test(main)) throw new Error("beta/index.html: the game script no longer ends with })();");
// An eval inside the game's IIFE sees all of its names, so tests can read state and call its functions.
const SCRIPT = main.replace(END, () => ";globalThis.__run=code=>eval(code);\n})();");

/** Opens the beta in a fresh browser tab with an empty save. Timers never fire. */
export function openBeta() {
  // Stands in for a canvas context: any property, call or assignment works and draws nothing.
  const blank: any = new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === "width" ? 10 : k === "data" ? new Uint8Array(4) : blank),
    apply: () => blank,
    construct: () => blank,
    set: () => true,
  });
  const element = (): object => ({
    style: {}, dataset: {}, classList: { add() {} }, getContext: () => blank, toDataURL: () => "data:,", querySelector: element,
    addEventListener() {}, append() {}, appendChild() {}, remove() {}, setAttribute() {}, click() {},
  });
  const storage = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) };
  };
  const never = () => new Promise<never>(() => {});
  const g: Record<string, unknown> = {
    console, URL, URLSearchParams, AbortController, Blob, crypto: globalThis.crypto, addEventListener() {}, localStorage: storage(), sessionStorage: storage(),
    document: { hidden: false, body: element(), head: element(), documentElement: element(), addEventListener() {}, getElementById: element, createElement: element },
    location: { hostname: "localhost", origin: "http://localhost", pathname: "/beta", search: "", hash: "", href: "http://localhost/beta" },
    history: { replaceState() {} }, navigator: { onLine: true }, Image: class { decode = never; }, ati: element(), fav: element(), man: element(),
    innerWidth: 390, innerHeight: 844, devicePixelRatio: 1, performance: { now: () => 0 }, getComputedStyle: () => ({ getPropertyValue: () => "0" }),
    matchMedia: () => ({ matches: false }), requestAnimationFrame() {}, setInterval: () => 0, setTimeout: () => 0, clearTimeout() {}, dbTrack() {}, fetch: never,
  };
  g.window = g;
  vm.createContext(g);
  vm.runInContext(SCRIPT, g, { filename: "beta/index.html" });
  /** Evaluates code inside the game and returns its last value. */
  return (code: string) => (g.__run as (code: string) => any)(code);
}
