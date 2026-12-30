import type { ReactNode } from "react";
import ShinyText from "@/components/bits/ShinyText";
import { Button } from "@/components/ui/button";
import type { Query } from "@/lib/api";
import { clock } from "@/lib/format";

export const Loading = ({ what }: { what: string }) => <ShinyText text={what} color="var(--muted)" shineColor="var(--ink)" speed={2.2} className="text-sm" />;

/** The first load, a failed load, or the page with a line on how fresh it is. Old numbers stay up while new ones load. */
export function Loaded<T extends object>({ q, what, about, bare, children }: { q: Query<T>; what: string; about?: string; /** no status line, for one card among others */ bare?: boolean; children: (d: T) => ReactNode }) {
  if (!q.data) {
    if (!q.failed) return <div className="grid min-h-72 place-items-center" role="status"><Loading what={`Loading ${what}`} /></div>;
    return (
      <div className="mx-auto mt-16 max-w-md rounded-2xl border border-line bg-card p-8 text-center">
        <h1 className="text-lg font-semibold">Could not load {what}</h1>
        <p className="mt-1 mb-5 text-muted">{q.failed.error || "The API did not answer. Check your connection."}</p>
        <Button onClick={q.retry}>Try again</Button>
      </div>
    );
  }
  const at = "generated_at" in q.data ? String(q.data.generated_at) : "";
  if (bare) return <div className={q.loading ? "min-w-0 opacity-60 transition-opacity delay-200" : "min-w-0"} aria-busy={q.loading}>{children(q.data)}</div>;
  return (
    <>
      {(about || at || q.loading || q.failed) && <p className="mb-3 flex min-h-5 flex-wrap items-center gap-x-2 text-[13px] text-muted" role="status">
        {about}{about && at && <span aria-hidden="true">·</span>}{at && `updated ${clock(at)}`}
        {q.loading && <Loading what="Updating" />}
        {q.failed && <span className="font-medium text-bad">Could not update. These are the last numbers that loaded. <button type="button" className="cursor-pointer underline" onClick={q.retry}>Try again</button></span>}
      </p>}
      {children(q.data)}
    </>
  );
}
