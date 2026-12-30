import { useEffect, useState } from "react";
import { Loaded } from "@/components/app/loaded";
import { PlayerLink } from "@/components/app/player";
import { DataTable } from "@/components/app/table";
import { Card, Nothing, Section } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TextField } from "@/components/ui/text-field";
import { useQuery } from "@/lib/api";
import { ago, dayLabel, dur, num, plural } from "@/lib/format";
import { title } from "@/lib/names";
import { dayQuery, describe, EVENT, type RangeKey, rangeQuery, today } from "@/lib/range";
import { go, playerHash } from "@/lib/route";
import type { BoardRow, PlayerRow } from "@/lib/types";

// The picker works in the browser's own time zone; only its calendar date is used.
const toDate = (day: string) => new Date(day + "T12:00:00"), fromDate = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");

export function PlayersView({ range, day, q, set }: { range: RangeKey; day: string; q: string; set: (patch: Record<string, string | null>, replace?: boolean) => void }) {
  const [text, setText] = useState(q), ok = /^\d{4}-\d{2}-\d{2}$/.test(day);
  useEffect(() => {
    const t = setTimeout(() => text.trim() !== q && set({ q: text.trim() || null }, true), 250);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => setText((t) => (t.trim() === q ? t : q)), [q]); // back button, or a link
  const list = useQuery<{ rows: PlayerRow[]; truncated: boolean }>(`/admin/players?${ok ? dayQuery(day) : rangeQuery(range)}${q ? "&q=" + encodeURIComponent(q) : ""}`);
  return (
    <Section title="Players">
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <div className="w-full sm:w-80"><TextField size="sm" type="search" aria-label="Search players" placeholder="Handle, name or device id" value={text} onChange={(e) => setText(e.target.value)} /></div>
        <div className="w-44"><DatePicker size="sm" aria-label="One day" placeholder="Pick one day" locale="en-US" weekStartsOn={1} value={ok ? toDate(day) : null} max={toDate(today())} onChange={(d) => set({ day: fromDate(d) })} /></div>
        {ok && <Button size="sm" variant="ghost" onClick={() => set({ day: null })}>Whole range</Button>}
      </div>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] ultra:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Loaded q={list} what="players" bare>
          {({ rows, truncated }) => (
            <Card title={ok ? `Active on ${dayLabel(day)}` : `Active, ${describe(range).replace(/^L/, "l")}`} sub={`${plural(rows.length, "player")}${truncated ? ", the most recent. Narrow the range or search to see others." : ""}${q ? ` matching "${q}"` : ""}`}>
              {rows.length ? (
                <DataTable key={`${range}${day}${q}`} rows={rows} pageSize={25} rowKey={(p) => p.user_id ?? p.install_id!} onRow={(p) => go(playerHash(p))} cols={[
                  { label: "Player", text: true, by: (p) => (p.name || p.handle || "~").toLowerCase(), cell: (p) => <PlayerLink p={p} /> },
                  { label: "Last active", by: (p) => p.last_active, cell: (p) => ago(p.last_active) }, { label: "Runs", by: (p) => p.runs, cell: (p) => num(p.runs) }, { label: "Devices", by: (p) => p.devices, cell: (p) => num(p.devices) },
                  { label: "Gold", by: (p) => p.gold ?? -1, cell: (p) => (p.gold == null ? <span className="text-muted">no save</span> : num(p.gold)) }, { label: "Codex", by: (p) => p.codex_items ?? -1, cell: (p) => (p.codex_items == null ? "" : num(p.codex_items)) },
                ]} />
              ) : <Nothing>{q ? "No players match that search" : "Nobody played in this range"}</Nothing>}
            </Card>
          )}
        </Loaded>
        <div className="flex min-w-0 flex-col gap-4 ultra:contents">
          <Board title="Leaderboard" sub="Best run of each player, all time" path="/admin/leaderboard?board=" boards={BOARDS} />
          <Board title={EVENT.name} sub="Most crowns adds up every run, the others take the best one" path={`/admin/events/${EVENT.id}/leaderboard?board=`} boards={EVENT_BOARDS} />
        </div>
      </div>
    </Section>
  );
}

type BoardDef = { value: string; label: string; head: string; show: (r: BoardRow) => string };
const kills = (r: BoardRow) => num(r.kills), time = (r: BoardRow) => dur(r.time_s);
const BOARDS: BoardDef[] = [
  { value: "fastest", label: "Fastest win", head: "Time", show: (r) => time(r) + (r.curse ? ` · curse ${r.curse}` : "") },
  { value: "survival", label: "Longest run", head: "Time", show: time }, { value: "kills", label: "Most kills", head: "Kills", show: kills },
];
const EVENT_BOARDS: BoardDef[] = [
  { value: "crowns", label: "Most crowns", head: "Crowns", show: (r) => `${num(r.crowns ?? 0)} · ${plural(r.rituals ?? 0, "ritual")}` }, { value: "fastest", label: "Fastest crown", head: "First crown", show: (r) => dur(r.first_crown_s ?? 0) },
  { value: "survival", label: "Longest survival", head: "Time", show: time }, { value: "kills", label: "Most kills", head: "Kills", show: kills },
];

function Board({ title: name, sub, path, boards }: { title: string; sub: string; path: string; boards: BoardDef[] }) {
  const [at, setAt] = useState(boards[0].value), b = boards.find((x) => x.value === at)!, q = useQuery<{ board: string; rows: BoardRow[] }>(path + at);
  return (
    <Card title={name} sub={sub}>
      <div className="mb-3 overflow-x-auto"><SegmentedControl size="sm" aria-label={`${name} board`} options={boards} value={at} onChange={setAt} /></div>
      <Loaded q={q} what="the board" bare>
        {({ board, rows }) => (board !== at ? null : rows.length ? (
          <DataTable key={at} rows={rows} pageSize={10} rowKey={(r) => r.user_id} onRow={(r) => go(playerHash(r))} cols={[
            { label: "#", text: true, cell: (r) => num(r.rank) }, { label: "Player", text: true, cell: (r) => <PlayerLink p={r} /> }, { label: b.head, cell: b.show }, { label: "Hero", text: true, cell: (r) => title(r.hero) },
          ]} />
        ) : <Nothing>No scores on this board yet</Nothing>)}
      </Loaded>
    </Card>
  );
}
