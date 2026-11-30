// Live balance: the published remote-config patch (GET /api/balance) merged over the bundled content.
// A patch that fails validation is ignored, so a bad publish can never break the game.
import { type Content, contentHash, mergePatch, parseContent } from "../content/schema.ts";
import { rawDefaults } from "../content/index.ts";

export interface LiveBalance {
  content: Content;
  /** Published config id, or 0 for the bundled defaults. */
  version: number;
  hash: string;
  note: string | null;
  error?: string;
}

export async function loadLiveBalance(base: Content, timeoutMs = 1500): Promise<LiveBalance> {
  const fallback = (error?: string): LiveBalance => ({ content: base, version: 0, hash: contentHash(base), note: null, error });
  if (new URLSearchParams(location.search).has("nolive")) return fallback("disabled by ?nolive");
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    const res = await fetch("/api/balance", { signal: ctl.signal, credentials: "omit" });
    clearTimeout(timer);
    if (!res.ok) return fallback(`HTTP ${res.status}`);
    const body = (await res.json()) as { version?: number; patch?: unknown; note?: string | null };
    if (!body.version || !body.patch) return fallback();
    const merged = mergePatch(structuredClone(rawDefaults), body.patch);
    const parsed = parseContent(merged);
    if (!parsed.ok) {
      console.warn("[balance] live patch rejected:", parsed.issues);
      return fallback("live patch invalid");
    }
    return { content: parsed.content, version: body.version, hash: contentHash(parsed.content), note: body.note ?? null };
  } catch (e) {
    return fallback(String(e));
  }
}
