import { type ReactNode, useEffect, useState } from "react";
import { Loading } from "@/components/app/loaded";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { refreshAll, request, setAccess, useAccess } from "@/lib/api";
import { isRange, RANGES, type RangeKey } from "@/lib/range";
import { go, toHash, useRoute, type View } from "@/lib/route";
import { store } from "@/lib/store";
import type { Me } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BetaView } from "@/views/beta";
import { Denied, SignIn } from "@/views/gates";
import { LiveView } from "@/views/live";
import { PlayersView } from "@/views/players";
import { ProfileView } from "@/views/profile";

const NAV: { view: Exclude<View, "profile">; label: string }[] = [{ view: "live", label: "Live" }, { view: "beta", label: "Beta" }, { view: "players", label: "Players" }];
const RANGE_STORE = { live: "cs_admin_range", players: "cs_admin_range", beta: "cs_admin_beta_range" } as const;

/** The range in the address wins, then the last one picked. The finished event is never remembered: it would open on old numbers. */
function pickRange(view: keyof typeof RANGE_STORE, asked: string | null): RangeKey {
  if (isRange(asked) && (view !== "beta" || asked !== "event")) return asked;
  const last = store.get(RANGE_STORE[view]);
  return isRange(last) && last !== "event" ? last : "7";
}

export function App() {
  const access = useAccess(), route = useRoute();
  useEffect(() => {
    void request<Me>("/me").then((r) => setAccess(r.data && !r.data.user ? "signed-out" : "ok")); // no answer: the view shows its own error
  }, []);
  // The address always says which range is on screen, so the back button and a shared link show the same numbers.
  useEffect(() => {
    if (access !== "ok" || route.view === "profile" || (route.view === "players" && route.params.get("day"))) return;
    const range = pickRange(route.view, route.params.get("range"));
    if (range !== route.params.get("range")) go(toHash(route.view, { ...Object.fromEntries(route.params), range }), true);
  });
  if (access === "checking") return <Waiting />;
  if (access === "signed-out") return <><title>Sign in · Admin · Crown Survivors</title><SignIn /></>;
  if (access === "denied") return <><title>No access · Admin · Crown Survivors</title><Denied /></>;
  if (route.view === "profile") return <Shell view="players"><ProfileView key={route.id} kind={route.kind!} id={route.id!} /></Shell>;

  const view = route.view, range = pickRange(view, route.params.get("range"));
  const set = (patch: Record<string, string | null>, replace = false) => go(toHash(view, { ...Object.fromEntries(route.params), ...patch }), replace);
  const setRange = (k: RangeKey) => {
    if (k !== "event") store.set(RANGE_STORE[view], k);
    set({ range: k, day: null });
  };
  return (
    <Shell view={view} range={route.params.get("day") && view === "players" ? null : range} setRange={setRange}>
      <title>{`${NAV.find((n) => n.view === view)!.label} · Admin · Crown Survivors`}</title>
      {view === "live" && <LiveView range={range} setRange={setRange} />}
      {view === "beta" && <BetaView range={range} version={route.params.get("v") ?? ""} setVersion={(v) => set({ v })} />}
      {view === "players" && <PlayersView range={range} day={route.params.get("day") ?? ""} q={route.params.get("q") ?? ""} set={set} />}
    </Shell>
  );
}

function Shell({ view, range, setRange, children }: { view: Exclude<View, "profile">; range?: RangeKey | null; setRange?: (k: RangeKey) => void; children: ReactNode }) {
  const [env, setEnv] = useState("");
  useEffect(() => void request<{ env?: string }>("/health").then((r) => setEnv(r.data?.env ?? "")), []);
  const ranges = RANGES.filter((r) => view !== "beta" || r.value !== "event");
  const signOut = () => void request("/auth/sign-out", {}).then(() => setAccess("signed-out"));
  return (
    <div className="mx-auto max-w-[3200px] px-4 pb-16 sm:px-6">
      <header className="sticky top-0 z-30 -mx-4 mb-6 border-b border-line bg-bg/90 px-4 backdrop-blur-md sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2 py-3 sm:gap-x-5">
          <a href="#live" className="flex items-center gap-2" aria-label="Crown Survivors admin, live numbers">
            <img src={`${import.meta.env.BASE_URL}crown.svg`} alt="" className="size-8" />
            <span className="hidden text-[17px] font-bold tracking-tight lg:inline">Crown Survivors</span>
          </a>
          {env && <EnvBadge env={env} />}
          <nav aria-label="Views" className="flex gap-1">
            {NAV.map((n) => (
              <a key={n.view} href={toHash(n.view)} aria-current={n.view === view ? "page" : undefined}
                className={cn("rounded-lg px-2.5 py-2 text-sm sm:px-3 font-medium text-muted hover:text-ink", n.view === view && "bg-subtle text-ink")}>{n.label}</a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 max-md:order-last max-md:w-full max-md:justify-end">
            {setRange && (
              <>
                <div className="max-xl:hidden"><SegmentedControl size="sm" aria-label="Range" options={ranges.map((r) => ({ value: r.value, label: r.label, ariaLabel: r.name }))} value={(range ?? "") as RangeKey} onChange={setRange} /></div>
                <div className="w-44 max-md:flex-1 xl:hidden"><Select size="sm" aria-label="Range" options={ranges.map((r) => ({ value: r.value, label: r.name }))} value={range ?? null} placeholder="One day" onChange={(v) => setRange(v as RangeKey)} /></div>
              </>
            )}
            <Button size="sm" variant="secondary" onClick={refreshAll}>Refresh</Button>
            <Button size="sm" variant="ghost" onClick={signOut} className="-mr-2">Sign out</Button>
          </div>
        </div>
      </header>
      <main><h1 className="sr-only">{NAV.find((n) => n.view === view)!.label}</h1>{children}</main>
    </div>
  );
}

/** Which deployment these numbers come from: previews have their own database. */
function EnvBadge({ env }: { env: string }) {
  const live = env === "production";
  return <Badge className={live ? "max-sm:hidden" : undefined} tone={live ? "success" : "neutral"} dot title={live ? "Live player data" : "Not the production deployment"}>{{ production: "Production", preview: "Preview", development: "Local" }[env] ?? env}</Badge>;
}

const Waiting = () => <div className="grid min-h-dvh place-items-center" role="status"><Loading what="Loading" /></div>;
