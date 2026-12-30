import { Funnel, Histogram, LineOverTime, type Series, Spark, StackOverTime } from "@/components/app/charts";
import { Loaded } from "@/components/app/loaded";
import { Card, Change, Facts, Grid, Nothing, RankBars, Section, Tile, Tiles } from "@/components/app/ui";
import { UpgradeGrid, upgradeSheet } from "@/components/app/upgrades";
import { Button } from "@/components/ui/button";
import { useQuery } from "@/lib/api";
import { change, longer, points } from "@/lib/delta";
import { compact, dayLabel, dur, hourLabel, num, pct, share } from "@/lib/format";
import { causeName, LIVE_UPGRADES, title } from "@/lib/names";
import { addDays, describe, EVENT, isOpen, previousQuery, type RangeKey, rangeQuery, versus } from "@/lib/range";
import type { AdminStats } from "@/lib/types";

const PLAYERS: Series[] = [{ key: "players", label: "Players", color: "var(--c-classic)" }, { key: "new_players", label: "New players", color: "var(--c-endless)" }];
const MODES: Series[] = [{ key: "runs_classic", label: "Classic", color: "var(--c-classic)" }, { key: "runs_halloween", label: "Halloween Endless", color: "var(--c-halloween)" }];

export function LiveView({ range, setRange }: { range: RangeKey; setRange: (k: RangeKey) => void }) {
  const q = useQuery<AdminStats>("/admin/stats?" + rangeQuery(range)), before = useQuery<AdminStats>("/admin/stats?" + previousQuery(range));
  return <Loaded q={q} what="live stats" about={describe(range)}>{(d) => <Live d={d} was={before.current ? before.data?.kpis : undefined} range={range} setRange={setRange} />}</Loaded>;
}

function Live({ d, was, range, setRange }: { d: AdminStats; was?: AdminStats["kpis"]; range: RangeKey; setRange: (k: RangeKey) => void }) {
  const k = d.kpis, p = d.progression, hourly = d.range.bucket === "hour", per = hourly ? "hour" : "day", vs = versus(range);
  const days = d.daily.map((r) => (hourly ? hourLabel(r.day) : dayLabel(r.day))), When = hourly ? "Hour" : "Day";
  const deaths = d.deaths.reduce((a, r) => a + r.n, 0), started = d.funnel[0]?.n ?? 0, saves = p.players > 0;
  return (
    <>
      <Section title="Live game">
        <Tiles>
          <Tile label="Players" value={k.players} change={<Change d={change(k.players, was?.players, num)} versus={vs} />} note={`${num(k.new_players)} for the first time`} spark={<Spark values={d.daily.map((r) => r.players)} label={`Players per ${per}`} />} />
          <Tile label="Sessions" value={k.sessions} change={<Change d={change(k.sessions, was?.sessions, num)} versus={vs} />} note={k.players ? `${(k.sessions / k.players).toFixed(1)} per player` : undefined} spark={<Spark values={d.daily.map((r) => r.sessions)} label={`Sessions per ${per}`} />} />
          <Tile label="Runs" value={k.runs} change={<Change d={change(k.runs, was?.runs, num)} versus={vs} />} note={`${compact(k.runs - k.halloween_runs)} Classic, ${compact(k.halloween_runs)} Halloween`} spark={<Spark values={d.daily.map((r) => r.runs_classic + r.runs_halloween)} label={`Runs per ${per}`} />} />
          <Tile label="Average session" value={dur(k.avg_session_s)} change={<Change d={longer(k.avg_session_s, was?.avg_session_s, dur)} versus={vs} />} note="Counts sessions with a run or a save change" />
        </Tiles>
        <div className="mt-3">
          <Facts items={[
            { label: "Signed in with X", value: pct(k.signed_in_share), note: <Change d={points(k.signed_in_share, was?.signed_in_share, k.players, was?.players)} versus={vs} /> },
            { label: "On a touch screen", value: pct(k.touch_share), note: "of sessions" },
            { label: "Runs per player", value: k.players ? (k.runs / k.players).toFixed(1) : "0" },
            { label: "Gold held", value: compact(p.gold_total), note: `median ${compact(p.gold_median)}` },
            { label: "Codex per player", value: `${p.avg_codex_items.toFixed(1)} items`, note: `${p.avg_codex_enemies.toFixed(1)} enemies` },
            { label: "Heroes unlocked", value: p.avg_heroes.toFixed(1), note: "per player" },
          ]} />
        </div>
      </Section>

      <Section title="Activity">
        <Grid className="ultra:grid-cols-2">
          <Card title={hourly ? "Hourly players" : "Daily players"} sub={`Different players per ${per}, and how many were new${isOpen(range) ? `. ${hourly ? "This hour" : "Today"} is still counting.` : ""}`} sheet={{ cols: [When, "Players", "New players", "Sessions"], rows: d.daily.map((r, i) => [days[i], num(r.players), num(r.new_players), num(r.sessions)]) }}>
            {k.players ? <LineOverTime rows={d.daily} series={PLAYERS} hourly={hourly} label={`Players and new players per ${per}`} /> : <Nothing />}
          </Card>
          <Card title={`Runs per ${per}`} sub="Finished runs by mode" sheet={{ cols: [When, "Classic", "Halloween", "Crowns"], rows: d.daily.map((r, i) => [days[i], num(r.runs_classic), num(r.runs_halloween), num(r.crowns)]) }}>
            {k.runs ? <StackOverTime rows={d.daily} series={MODES} hourly={hourly} label={`Runs per ${per} by mode`} /> : <Nothing />}
          </Card>
        </Grid>
      </Section>

      <Section title="Heroes and progression" note={saves ? `Gold, codex and upgrades from the latest save of ${num(p.players)} players` : undefined}>
        <Grid className="lg:grid-cols-[1fr_1.5fr_1fr] ultra:grid-cols-[1fr_1.2fr_1fr_1fr_1fr]">
          <Card title="Heroes" sub="Runs per hero" sheet={{ cols: ["Hero", "Runs", "Wins", "Crowns"], rows: d.heroes.map((h) => [title(h.hero), num(h.runs), num(h.wins), num(h.crowns)]) }}>
            {d.heroes.length ? <RankBars label="Runs per hero" rows={d.heroes.map((h) => ({ key: h.hero, label: title(h.hero), value: h.runs, right: num(h.runs), note: `${num(h.wins)} classic wins` }))} /> : <Nothing />}
          </Card>
          <Card title="Gold balances" sub="Players by gold on hand" sheet={{ cols: ["Gold", "Players"], rows: p.gold_buckets.map((b) => [b.label, num(b.n)]) }}>
            {saves ? <Histogram rows={p.gold_buckets} label="Players by gold balance" unit="Players" /> : <Nothing />}
          </Card>
          <Card title="Codex items seen" sub="Players by items discovered" sheet={{ cols: ["Items seen", "Players"], rows: p.codex_buckets.map((b) => [b.label, num(b.n)]) }}>
            {saves ? <Histogram rows={p.codex_buckets} label="Players by codex items seen" unit="Players" /> : <Nothing />}
          </Card>
          <Card title="Shop upgrades" sub="Share of players at each level. Stronger colour, more players." className="lg:col-span-3 ultra:col-span-2" sheet={upgradeSheet(p.upgrades, LIVE_UPGRADES)}>
            {saves ? <UpgradeGrid rows={p.upgrades} names={LIVE_UPGRADES} /> : <Nothing />}
          </Card>
        </Grid>
      </Section>

      <Section title={EVENT.name} note={`${num(p.crowns_held)} Pumpkin Crowns held by ${num(p.crown_holders)} players`}>
        {k.halloween_runs || k.crowns_earned ? (
          <Grid>
            <Card title="Pumpkin Crowns earned" sub={`Per ${per}`} sheet={{ cols: [When, "Crowns"], rows: d.daily.map((r, i) => [days[i], num(r.crowns)]) }}>
              <p className="mb-2 text-3xl font-semibold tabular">{num(k.crowns_earned)}</p>
              <Histogram rows={d.daily.map((r, i) => ({ label: days[i], n: r.crowns }))} label={`Pumpkin Crowns per ${per}`} unit="Crowns" color="var(--c-halloween)" />
            </Card>
            <Card title="What ends Halloween runs" sub="Deaths by cause" sheet={{ cols: ["Cause", "Deaths"], rows: d.deaths.map((r) => [causeName(r.cause), num(r.n)]) }}>
              {deaths ? <RankBars label="Halloween deaths by cause" rows={d.deaths.map((r) => ({ key: r.cause, label: causeName(r.cause), value: r.n, color: "var(--c-halloween)", right: share(r.n, deaths), note: num(r.n) }))} /> : <Nothing>No Halloween deaths in this range</Nothing>}
            </Card>
            <Card title="Event funnel" sub="Players reaching each step, and the share of everyone who played" wide sheet={{ cols: ["Step", "Players", "Of all", "Of the step before"], rows: d.funnel.map((s, i) => [s.stage, num(s.n), share(s.n, started), i ? share(s.n, d.funnel[i - 1].n) : ""]) }}>
              {started ? <Funnel stages={d.funnel} label="Players reaching each step of the event" /> : <Nothing />}
            </Card>
          </Grid>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong px-5 py-4">
            <p className="text-muted">No event runs in this range. It closed on {dayLabel(addDays(EVENT.to, -1))}.</p>
            <Button size="sm" variant="secondary" onClick={() => setRange("event")}>Show the event</Button>
          </div>
        )}
      </Section>
    </>
  );
}
