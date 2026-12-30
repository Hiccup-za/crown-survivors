import { type ReactNode, useState } from "react";
import { Histogram, LineOverTime, type Series, Spark, StackOverTime } from "@/components/app/charts";
import { Loaded } from "@/components/app/loaded";
import { DataTable } from "@/components/app/table";
import { Card, Change, Grid, Nothing, RankBars, Section, Tile, Tiles } from "@/components/app/ui";
import { UpgradeGrid, upgradeSheet } from "@/components/app/upgrades";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { useQuery } from "@/lib/api";
import { change, longer, points } from "@/lib/delta";
import { compact, dayLabel, dayTime, dur, hourLabel, num, pct, plural, share } from "@/lib/format";
import { BETA_MODES, BETA_UPGRADES, causeName, ITEM_KINDS, type ItemKind, itemName, modeName, resultName, title } from "@/lib/names";
import { describe, isOpen, previousQuery, type RangeKey, rangeQuery, versus } from "@/lib/range";
import type { BetaRun, BetaStats } from "@/lib/types";
import { cn } from "@/lib/utils";

const PLAYERS: Series[] = [{ key: "players", label: "Players", color: "var(--c-classic)" }, { key: "new_players", label: "New players", color: "var(--c-endless)" }];
const MODES: Series[] = [
  { key: "classic", label: "Classic", color: "var(--c-classic)" }, { key: "halloween", label: "Harvest Moon", color: "var(--c-halloween)" },
  { key: "endless", label: "Endless", color: "var(--c-endless)" }, { key: "challenge", label: "Challenges", color: "var(--c-challenge)" },
];
const versionLabel = (d: BetaStats, id: string) => { const i = d.versions.findIndex((v) => v.version === id); return i < 0 ? "" : `v${i + 1}`; };

export function BetaView({ range, version, setVersion }: { range: RangeKey; version: string; setVersion: (v: string | null) => void }) {
  const only = version ? "&version=" + encodeURIComponent(version) : "";
  const q = useQuery<BetaStats>(`/admin/beta?${rangeQuery(range)}${only}`), before = useQuery<BetaStats>(`/admin/beta?${previousQuery(range)}${only}`);
  return (
    <Loaded q={q} what="beta stats" about={`${describe(range)}. Beta only, never mixed into Live or Players`}>
      {(d) => <Beta d={d} was={before.current ? before.data?.kpis : undefined} range={range} version={version} setVersion={setVersion} />}
    </Loaded>
  );
}

function Beta({ d, was, range, version, setVersion }: { d: BetaStats; was?: BetaStats["kpis"]; range: RangeKey; version: string; setVersion: (v: string | null) => void }) {
  const k = d.kpis, hourly = d.range.bucket === "hour", per = hourly ? "hour" : "day", vs = versus(range), When = hourly ? "Hour" : "Day";
  const days = d.daily.map((r) => (hourly ? hourLabel(r.day) : dayLabel(r.day))), rate = (x: BetaStats["kpis"]) => (x.classic_runs ? x.classic_wins / x.classic_runs : 0), gaveUp = (x: BetaStats["kpis"]) => (x.runs ? x.quits / x.runs : 0);
  const deaths = d.deaths.reduce((a, x) => a + x.n, 0), top = d.deaths.slice(0, 10), rest = d.deaths.slice(10).reduce((a, x) => a + x.n, 0);
  const minutes = d.death_minutes.map((n, i) => ({ label: i === d.death_minutes.length - 1 ? `${i}+` : String(i), n })), peak = minutes.reduce((a, m) => (m.n > a.n ? m : a), minutes[0]);
  return (
    <>
      <Section title="Beta">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-80">
            <Select size="sm" aria-label="Beta version" value={version} onChange={(v) => setVersion(v || null)}
              options={[{ value: "", label: "All versions" }, ...d.versions.map((v, i) => ({ value: v.version, label: `v${i + 1} · ${v.version}`, description: `First played ${dayTime(v.first_at)}, ${plural(v.runs, "run")}` })).reverse()]} />
          </div>
          {version && <Button size="sm" variant="ghost" onClick={() => setVersion(null)}>Show all versions</Button>}
        </div>
        <Tiles>
          <Tile label="Players" value={k.players} change={<Change d={change(k.players, was?.players, num)} versus={vs} />} note={`${num(k.new_players)} new to the beta`} spark={<Spark values={d.daily.map((r) => r.players)} label={`Players per ${per}`} />} />
          <Tile label="Runs" value={k.runs} change={<Change d={change(k.runs, was?.runs, num)} versus={vs} />} note={k.players ? `${(k.runs / k.players).toFixed(1)} per player` : undefined} spark={<Spark values={d.daily.map((r) => r.classic + r.halloween + r.endless + r.challenge)} label={`Runs per ${per}`} />} />
          <Tile label="Median run" value={dur(k.median_run_s)} change={<Change d={longer(k.median_run_s, was?.median_run_s, dur)} good="none" versus={vs} />} note="All modes" />
          <Tile label="Average session" value={dur(k.avg_session_s)} change={<Change d={longer(k.avg_session_s, was?.avg_session_s, dur)} versus={vs} />} note={`${plural(k.sessions, "session")} in total`} />
          <Tile label="Classic win rate" value={rate(k)} percent change={<Change d={points(rate(k), was && rate(was), k.classic_runs, was?.classic_runs)} good="none" versus={vs} />} note={`${num(k.classic_wins)} of ${plural(k.classic_runs, "run")}`} />
          <Tile label="Gave up" value={gaveUp(k)} percent change={<Change d={points(gaveUp(k), was && gaveUp(was), k.runs, was?.runs)} good="down" versus={vs} />} note={`${num(k.quits)} of ${plural(k.runs, "run")}`} />
          <Tile label="Signed in with X" value={k.signed_in_share} percent note="of players" />
          <Tile label="On a touch screen" value={k.touch_share} percent note="of sessions" />
        </Tiles>
      </Section>

      <Section title="Is it getting better?" note="Every version over its whole life, newest first. The range does not apply here.">
        <Card title="Versions" sub="Pick one to filter the whole page"><Versions d={d} version={version} setVersion={setVersion} /></Card>
      </Section>

      <Section title="Where runs end">
        <Grid>
          <Card title="When runs end" sub={peak?.n ? `Most deaths in minute ${peak.label} (${share(peak.n, deaths)}). A spike is a difficulty wall.` : "Deaths by minute of the run"} sheet={{ cols: ["Minute", "Deaths"], rows: minutes.map((m) => [m.label, num(m.n)]) }}>
            {deaths ? <Histogram rows={minutes} label="Deaths by minute of the run" unit="Deaths" /> : <Nothing>No deaths in this range</Nothing>}
          </Card>
          <Card title="What ends runs" sub="What dealt the last hit" sheet={{ cols: ["Cause", "Deaths"], rows: d.deaths.map((x) => [causeName(x.cause), num(x.n)]) }}>
            {deaths ? <RankBars label="Deaths by cause" rows={[...top.map((x) => ({ key: x.cause, label: causeName(x.cause), value: x.n })), ...(rest ? [{ key: "rest", label: "Everything else", value: rest }] : [])].map((x) => ({ ...x, color: x.key === "rest" ? "var(--line-strong)" : "var(--c-classic)", right: share(x.value, deaths), note: num(x.value) }))} /> : <Nothing>No deaths in this range</Nothing>}
          </Card>
          <Card title="Modes" sub="Averages over the runs in this range" wide>
            {d.modes.length ? (
              <DataTable rows={d.modes} rowKey={(m) => m.mode} cols={[
                { label: "Mode", cell: (m) => modeName(m.mode), by: (m) => modeName(m.mode), text: true }, { label: "Runs", cell: (m) => num(m.runs), by: (m) => m.runs }, { label: "Players", cell: (m) => num(m.players), by: (m) => m.players },
                { label: "Won", cell: (m) => (m.mode === "classic" ? `${num(m.wins)} (${share(m.wins, m.runs)})` : num(m.wins)), by: (m) => m.wins }, { label: "Gave up", cell: (m) => share(m.quits, m.runs), by: (m) => m.quits / m.runs },
                { label: "Median run", cell: (m) => dur(m.median_s), by: (m) => m.median_s }, { label: "Kills", cell: (m) => num(m.avg_kills), by: (m) => m.avg_kills }, { label: "Level", cell: (m) => num(m.avg_level), by: (m) => m.avg_level }, { label: "Gold", cell: (m) => num(m.avg_gold), by: (m) => m.avg_gold },
              ]} />
            ) : <Nothing />}
          </Card>
        </Grid>
      </Section>

      <Section title="Latest runs"><Runs d={d} /></Section>

      <Section title="What people play">
        <Grid>
          <Items d={d} />
          <Card title="Heroes" sub="Runs per hero" sheet={{ cols: ["Hero", "Runs", "Wins", "Median run"], rows: d.heroes.map((h) => [title(h.hero), num(h.runs), num(h.wins), dur(h.median_s)]) }}>
            {d.heroes.length ? <RankBars label="Runs per hero" rows={d.heroes.map((h) => ({ key: h.hero, label: title(h.hero), value: h.runs, right: num(h.runs), note: `${plural(h.wins, "win")}, median ${dur(h.median_s)}` }))} /> : <Nothing />}
          </Card>
          <Card title="Shop upgrades" sub="Share of beta players at each level, from their latest save. They start with their live upgrades." wide sheet={upgradeSheet(d.upgrades, BETA_UPGRADES)}>
            {d.upgrades.length ? <UpgradeGrid rows={d.upgrades} names={BETA_UPGRADES} /> : <Nothing />}
          </Card>
        </Grid>
      </Section>

      <Section title="Activity">
        <Grid className="ultra:grid-cols-2">
          <Card title={hourly ? "Hourly players" : "Daily players"} sub={`Different players per ${per}, and how many were new${isOpen(range) ? `. ${hourly ? "This hour" : "Today"} is still counting.` : ""}`} sheet={{ cols: [When, "Players", "New players"], rows: d.daily.map((r, i) => [days[i], num(r.players), num(r.new_players)]) }}>
            {k.players ? <LineOverTime rows={d.daily} series={PLAYERS} hourly={hourly} label={`Beta players and new players per ${per}`} /> : <Nothing />}
          </Card>
          <Card title={`Runs per ${per}`} sub="Finished runs by mode" sheet={{ cols: [When, ...MODES.map((m) => m.label)], rows: d.daily.map((r, i) => [days[i], num(r.classic), num(r.halloween), num(r.endless), num(r.challenge)]) }}>
            {k.runs ? <StackOverTime rows={d.daily} series={MODES} hourly={hourly} label={`Beta runs per ${per} by mode`} /> : <Nothing />}
          </Card>
        </Grid>
      </Section>
    </>
  );
}

function Versions({ d, version, setVersion }: { d: BetaStats; version: string; setVersion: (v: string | null) => void }) {
  if (!d.versions.length) return <Nothing>No beta runs yet</Nothing>;
  type V = BetaStats["versions"][number] & { name: string; prev?: BetaStats["versions"][number] };
  const rows: V[] = d.versions.map((v, i) => ({ ...v, name: `v${i + 1}`, prev: d.versions[i - 1] })).reverse(), pick = (v: V) => setVersion(v.version === version ? null : v.version);
  const cell = (text: string, delta: ReactNode) => <span className="inline-flex items-baseline gap-2">{delta}<span>{text}</span></span>, vs = (v: V) => `the version before, ${versionLabel(d, v.prev?.version ?? "")}`;
  return (
    <DataTable rows={rows} rowKey={(v) => v.version} pageSize={8} onRow={pick} cols={[
      { label: "Version", text: true, cell: (v) => <button type="button" aria-pressed={v.version === version} onClick={() => pick(v)} className="cursor-pointer"><b className={cn("font-semibold", v.version === version && "text-accent")}>{v.name}</b> <code className="text-xs text-muted">{v.version}</code></button> },
      { label: "First played", text: true, cell: (v) => dayTime(v.first_at) },
      { label: "Runs", cell: (v) => num(v.runs), by: (v) => v.runs }, { label: "Players", cell: (v) => num(v.players), by: (v) => v.players },
      { label: "Median run", by: (v) => v.median_s, cell: (v) => cell(dur(v.median_s), v.prev && Math.min(v.runs, v.prev.runs) >= 10 && <Change d={longer(v.median_s, v.prev.median_s, dur)} good="none" versus={vs(v)} />) },
      { label: "Classic win rate", by: (v) => v.classic_wins / (v.classic_runs || 1), cell: (v) => cell(v.classic_runs ? share(v.classic_wins, v.classic_runs) : "no runs", v.prev && <Change d={points(v.classic_wins / (v.classic_runs || 1), v.prev.classic_wins / (v.prev.classic_runs || 1), v.classic_runs, v.prev.classic_runs)} good="none" versus={vs(v)} />) },
      { label: "Gave up", by: (v) => v.quits / v.runs, cell: (v) => cell(share(v.quits, v.runs), v.prev && <Change d={points(v.quits / v.runs, v.prev.quits / v.prev.runs, v.runs, v.prev.runs)} good="down" versus={vs(v)} />) },
    ]} />
  );
}

function Items({ d }: { d: BetaStats }) {
  const [kind, setKind] = useState<ItemKind>("w"), rows = d.items.filter((x) => x.kind === kind);
  return (
    <Card title="Items" sub="What runs ended with. A long median can mean strong, or just picked late.">
      <div className="mb-3 overflow-x-auto"><SegmentedControl size="sm" aria-label="Item kind" options={ITEM_KINDS} value={kind} onChange={setKind} /></div>
      {rows.length ? (
        <DataTable key={kind} rows={rows} rowKey={(x) => x.key} pageSize={13} cols={[
          { label: "Item", cell: (x) => itemName(kind, x.key), by: (x) => itemName(kind, x.key), text: true },
          { label: "Picked in", by: (x) => x.runs, className: "w-2/5", cell: (x) => <span className="flex items-center justify-end gap-2"><span aria-hidden="true" className="h-2 min-w-10 flex-1 rounded-r-[4px] bg-subtle"><span className="block h-full rounded-r-[4px]" style={{ width: pct(x.runs / d.kpis.runs), background: "var(--c-classic)" }} /></span>{share(x.runs, d.kpis.runs)}</span> },
          { label: "Runs", cell: (x) => num(x.runs), by: (x) => x.runs }, { label: "Median run", cell: (x) => dur(x.median_s), by: (x) => x.median_s }, { label: "Avg level", cell: (x) => x.avg_level.toFixed(1), by: (x) => x.avg_level },
        ]} />
      ) : <Nothing>None picked in this range</Nothing>}
    </Card>
  );
}

const who = (r: BetaRun) => r.name || (r.handle && "@" + r.handle) || `Device ${r.install_id.slice(0, 8)}`;
const result = (r: BetaRun) => (r.result === "death" ? `Died: ${causeName(r.death_cause)}` : resultName(r.result));
const RESULTS = [{ value: "", label: "Any result" }, { value: "win", label: "Won" }, { value: "quit", label: "Gave up" }, { value: "death", label: "Died" }];

function Runs({ d }: { d: BetaStats }) {
  const all = d.recent as BetaRun[], [mode, setMode] = useState(""), [res, setRes] = useState(""), [text, setText] = useState(""), [open, setOpen] = useState<BetaRun | null>(null);
  const t = text.trim().toLowerCase();
  const haystack = (r: BetaRun) => [who(r), r.handle, title(r.hero), result(r), ...Object.entries(r.build ?? {}).flatMap(([kind, items]) => Object.keys(items ?? {}).map((id) => itemName(kind, id)))].join(" ").toLowerCase();
  const rows = all.filter((r) => (!mode || r.mode === mode) && (!res || r.result === res) && (!t || haystack(r).includes(t)));
  return (
    <Card title="Run by run" sub={`${rows.length === all.length ? `The last ${num(all.length)}` : `${num(rows.length)} of the last ${num(all.length)}`} runs in this range. Open one for its full build.`}>
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="w-full sm:w-64"><TextField size="sm" type="search" aria-label="Search runs" placeholder="Player, hero, item or killer" value={text} onChange={(e) => setText(e.target.value)} /></div>
        <div className="w-40 max-sm:flex-1"><Select size="sm" aria-label="Mode" value={mode} onChange={setMode} options={[{ value: "", label: "Any mode" }, ...Object.entries(BETA_MODES).map(([value, label]) => ({ value, label }))]} /></div>
        <div className="w-36 max-sm:flex-1"><Select size="sm" aria-label="Result" value={res} onChange={setRes} options={RESULTS} /></div>
      </div>
      {rows.length ? (
        <DataTable key={mode + res + t} rows={rows} pageSize={12} rowKey={(r) => r.created_at + r.install_id} onRow={setOpen} cols={[
          { label: "When", text: true, by: (r) => r.created_at, cell: (r) => <button type="button" className="cursor-pointer underline decoration-line-strong underline-offset-4" onClick={() => setOpen(r)}>{dayTime(r.created_at)}</button> },
          { label: "Player", text: true, by: who, cell: who }, { label: "Mode", text: true, by: (r) => modeName(r.mode), cell: (r) => modeName(r.mode) + (r.curse ? ` · curse ${r.curse}` : "") }, { label: "Hero", text: true, by: (r) => r.hero, cell: (r) => title(r.hero) },
          { label: "Result", text: true, by: result, cell: result }, { label: "Time", by: (r) => r.time_s, cell: (r) => dur(r.time_s) }, { label: "Kills", by: (r) => r.kills, cell: (r) => num(r.kills) }, { label: "Level", by: (r) => r.level, cell: (r) => num(r.level) },
          { label: "Gold", by: (r) => r.gold_earned, cell: (r) => num(r.gold_earned) }, { label: "Version", cell: (r) => versionLabel(d, r.version) },
        ]} />
      ) : <Nothing>{all.length ? "No runs match" : undefined}</Nothing>}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)} title={open ? `${who(open)}, ${modeName(open.mode)}` : ""}>{open && <RunDetail r={open} version={versionLabel(d, open.version)} />}</Dialog>
    </Card>
  );
}

function RunDetail({ r, version }: { r: BetaRun; version: string }) {
  const facts: [string, ReactNode][] = [["Result", result(r)], ["Time", dur(r.time_s)], ["Kills", num(r.kills)], ["Level", num(r.level)], ["Gold", num(r.gold_earned)], ["Curse", r.curse ? num(r.curse) : "none"], ["Bosses", r.bosses == null ? "none" : num(r.bosses)], ["Crowns", r.crowns == null ? "none" : num(r.crowns)], ["Version", version]];
  return (
    <div className="flex flex-col gap-5">
      <p className="text-[13px] text-muted">{title(r.hero)}, {dayTime(r.created_at)}</p>
      <dl className="grid grid-cols-3 gap-3 text-[13px]">{facts.map(([l, v]) => <div key={l}><dt className="text-xs text-muted">{l}</dt><dd className="font-medium tabular">{v}</dd></div>)}</dl>
      {[...ITEM_KINDS].reverse().map(({ value, label }) => {
        const items = Object.entries(r.build?.[value] ?? {});
        return items.length ? (
          <div key={value}>
            <h3 className="mb-1.5 text-xs text-muted">{label}</h3>
            <div className="flex flex-wrap gap-1.5">{items.map(([id, level]) => <Badge key={id} size="md">{itemName(value, id)}{value === "w" || value === "ps" ? ` ${level}` : ""}</Badge>)}</div>
          </div>
        ) : null;
      })}
    </div>
  );
}
