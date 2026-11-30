// Run telemetry to the existing first-party endpoint (POST /api/t, docs/telemetry.md).
// Adds the 3D client's balance fields: client, balance_version, balance_hash and draft offers.
import type { Sim } from "../sim/state.ts";

const INSTALL_KEY = "crownsurv3d_install";
const uuid = () =>
  crypto.randomUUID?.() ??
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));

function installId(): string {
  try {
    let id = localStorage.getItem(INSTALL_KEY);
    if (!id) localStorage.setItem(INSTALL_KEY, (id = uuid()));
    return id;
  } catch {
    return uuid();
  }
}
const SESSION = uuid();

/** Production host only, unless ?telemetry=1. Debug runs (god mode) never report. */
export function telemetryEnabled(): boolean {
  const q = new URLSearchParams(location.search);
  if (q.get("telemetry") === "0") return false;
  return q.get("telemetry") === "1" || location.hostname === "crown-survivors.vercel.app";
}

/** Card keys like "w:bolt" become build keys the API accepts ([a-z0-9:_-]). */
const keyMap = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.min(9999, Math.round(v))]));

export async function sendRun(sim: Sim, balance: { version: number; hash: string }, debug: boolean): Promise<void> {
  if (!telemetryEnabled() || debug || !sim.over) return;
  const o = sim.over;
  const body = {
    v: 1,
    install_id: installId(),
    session_id: SESSION,
    touch: matchMedia("(pointer: coarse)").matches,
    snap: null,
    run: {
      mode: "classic",
      event_id: null,
      client: "three",
      balance_version: balance.version,
      balance_hash: balance.hash,
      hero: o.hero,
      result: o.win ? "win" : "death",
      time_s: Math.floor(o.time),
      kills: o.kills,
      level: o.level,
      gold_earned: o.gold,
      curse: sim.curse,
      bosses: o.bosses,
      death_cause: o.cause,
      build: { w: keyMap(sim.weapons), ps: keyMap(sim.passives), evo: keyMap(sim.evolved), inf: keyMap(sim.endless) },
      offers: keyMap(sim.log.offers),
    },
  };
  try {
    await fetch("/api/t", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true });
  } catch {
    /* telemetry is best-effort */
  }
}
