import { useEffect, useState } from "react";
import { Loaded } from "@/components/app/loaded";
import { DataTable } from "@/components/app/table";
import { Card, Grid, Nothing, Section, Tile, Tiles } from "@/components/app/ui";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useQuery } from "@/lib/api";
import { ago, compact, dayLabel, dayTime, dur, num, plural } from "@/lib/format";
import { causeName, codexName, HEROES, LIVE_UPGRADES, resultName, title } from "@/lib/names";
import { go } from "@/lib/route";
import type { Device, Profile } from "@/lib/types";
import { cn } from "@/lib/utils";

/** One X account with every device it signed in on, or one device that never signed in. Live game only: beta runs stay in the Beta view. */
export function ProfileView({ kind, id }: { kind: "user" | "install"; id: string }) {
  const q = useQuery<Profile>(`/admin/players/${kind}/${encodeURIComponent(id)}`), account = kind === "install" && q.data?.kind === "user" ? q.data.user?.id : null;
  useEffect(() => { if (account) go(`#player/user/${encodeURIComponent(account)}`, true); }, [account]); // a device that signed in opens as its account
  const name = q.data ? q.data.user?.name ?? "Anonymous player" : q.failed?.status === 404 ? "Player not found" : "Player";
  return (
    <>
      <title>{`${name} · Admin · Crown Survivors`}</title>
      <a href="#players" className="mb-4 inline-block text-[13px] text-muted hover:text-ink">‹ Players</a>
      {q.failed?.status === 404 ? <Nothing>No sessions, saves, runs or scores for this id.</Nothing> : <Loaded q={q} what="this player">{(p) => <Player p={p} />}</Loaded>}
    </>
  );
}

const deviceName = (d: Device, i: number, all: Device[]) => (d.touch ? "Mobile" : "Desktop") + (all.length > 1 ? ` ${i + 1}` : "");
const BOARDS = [["fastest", "Fastest win"], ["survival", "Longest run"], ["kills", "Most kills"]] as const;

function Player({ p }: { p: Profile }) {
  const { user: u, devices, save, runs } = p, [at, setAt] = useState(save ? "cloud" : "0");
  const cloud = at === "cloud" && !!save, device = cloud ? null : devices[Number(at)] ?? null, s = cloud ? save : device?.snapshot ?? null;
  const seen = devices.map((d) => d.last_seen).filter((t): t is string => !!t).sort().pop();
  const saves = [...(save ? [{ value: "cloud", label: "Cloud save" }] : []), ...devices.map((d, i) => ({ value: String(i), label: deviceName(d, i, devices) }))];
  return (
    <>
      <div className="mb-4 flex items-center gap-4 rounded-2xl border border-line bg-card p-5">
        <Avatar size={40} name={u?.name ?? "Anonymous"} src={u?.avatar ?? undefined} seed={u?.id ?? devices[0]?.install_id} />
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-lg font-semibold">{u?.name ?? "Anonymous player"}<Badge tone="neutral">{u ? "Signed in with X" : "Never signed in"}</Badge></h1>
          <p className="text-[13px] break-words text-muted">
            {u ? <>{u.handle && <><a className="underline underline-offset-2" href={`https://x.com/${encodeURIComponent(u.handle)}`} target="_blank" rel="noopener noreferrer">@{u.handle}</a>, </>}account since {dayLabel(u.created_at.slice(0, 10))}</> : <>Progress lives on this one device: <code>{devices[0]?.install_id}</code></>}
          </p>
          <p className="text-[13px] text-muted">{plural(devices.length, "device")}{seen && `, last seen ${ago(seen)}`}, {plural(runs.total, "run")} recorded</p>
        </div>
      </div>

      <Section title="Save">
        {saves.length > 1 && <div className="mb-2 overflow-x-auto"><SegmentedControl size="sm" aria-label="Save" options={saves} value={at} onChange={setAt} /></div>}
        <p className="mb-3 text-[13px] text-muted">
          {cloud ? `The account's one save, merged from every device. Version ${num(save.version)}, changed ${ago(save.updated_at)}.` : device?.last_seen ? `${save ? "The last save this device uploaded, kept as history" : "This account has not synced yet, so each device has its own save"}. Seen ${ago(device.last_seen)}.` : ""}
        </p>
        {s ? (
          <>
            <Tiles>
              <Tile label="Gold" value={s.gold} note="on hand" />
              <Tile label="Runs" value={s.runs} note={plural(s.wins, "win")} />
              <Tile label="Kills" value={compact(s.kills)} note="all time" />
              <Tile label="Best time" value={dur(s.best_s)} note={`highest curse ${s.max_curse}`} />
              <Tile label="Heroes" value={`${s.chars.length} of ${HEROES.length}`} note="unlocked" />
              <Tile label="Codex" value={`${num(s.codex_items)} items`} note={`${num(s.codex_enemies)} enemies seen`} />
              <Tile label="Pumpkin Crowns" value={s.pumpkin_crowns} note="held" />
              {device ? <Tile label="Sessions" value={device.sessions} note={device.first_seen ? `since ${dayLabel(device.first_seen.slice(0, 10))}` : undefined} /> : <Tile label="Devices" value={devices.length} note="signed in" />}
            </Tiles>
            <Grid className="mt-4">
              <Card title="Shop upgrades" sub="Level bought of each">
                <ul className="flex flex-col gap-2 text-[13px]">
                  {LIVE_UPGRADES.map(([id, name, max]) => { const l = s.meta[id] ?? 0; return (
                    <li key={id} className="grid grid-cols-[6rem_1fr_4rem] items-center gap-3"><span>{name}</span><span aria-hidden="true" className="h-2 rounded-r-[4px] bg-subtle"><span className="block h-full rounded-r-[4px] bg-(--c-classic)" style={{ width: `${Math.min(100, (l / max) * 100)}%` }} /></span><span className="text-right tabular">{l} / {max}</span></li>
                  ); })}
                </ul>
              </Card>
              <Card title="Heroes" sub="Unlocked heroes, and Classic wins with each">
                <ul className="flex flex-col gap-2 text-[13px]">
                  {HEROES.map((h, i) => { const has = s.chars.includes(i), won = s.wins_by[i] ?? 0; return <li key={h} className={cn("flex justify-between", !has && "text-muted")}><span>{h}</span><span className="tabular">{has ? plural(won, "win") : "locked"}</span></li>; })}
                </ul>
              </Card>
              <Codex codex={s.codex} />
              {p.boards && <Boards boards={p.boards} />}
            </Grid>
          </>
        ) : (
          <>
            <Card title="No save yet"><Nothing>{device ? "It uploads the next time they open the game." : "No device has reported in yet."}</Nothing></Card>
            {p.boards && <Grid className="mt-4"><Boards boards={p.boards} /></Grid>}
          </>
        )}
      </Section>

      <Section title="Runs">
        <Card title="Recent runs" sub={`${plural(runs.total, "run")}: ${plural(runs.wins, "win")}, ${num(runs.halloween)} Halloween, ${num(runs.gold_earned)} gold earned${runs.crowns ? `, ${plural(runs.crowns, "crown")}` : ""}. Latest ${runs.recent.length} below.`}>
          {runs.recent.length ? (
            <DataTable rows={runs.recent} pageSize={15} rowKey={(r, i) => r.created_at + i} cols={[
              { label: "When", text: true, by: (r) => r.created_at, cell: (r) => dayTime(r.created_at) }, { label: "Mode", text: true, by: (r) => r.mode, cell: (r) => (r.mode === "halloween" ? "Halloween" : "Classic") }, { label: "Hero", text: true, by: (r) => r.hero, cell: (r) => title(r.hero) },
              { label: "Result", text: true, by: (r) => r.result, cell: (r) => resultName(r.result) }, { label: "Time", by: (r) => r.time_s, cell: (r) => dur(r.time_s) }, { label: "Kills", by: (r) => r.kills, cell: (r) => num(r.kills) }, { label: "Level", by: (r) => r.level, cell: (r) => num(r.level) },
              { label: "Gold", by: (r) => r.gold_earned, cell: (r) => num(r.gold_earned) }, { label: "Detail", text: true, cell: detail },
            ]} />
          ) : <Nothing>No runs recorded yet</Nothing>}
        </Card>
      </Section>
    </>
  );
}

const detail = (r: Profile["runs"]["recent"][number]) =>
  (r.mode === "halloween" ? [r.crowns != null && plural(r.crowns, "crown"), r.night_rank && `night ${r.night_rank}`, r.death_cause && causeName(r.death_cause)] : [r.bosses != null && `${r.bosses}/5 bosses`, r.curse && `curse ${r.curse}`]).filter(Boolean).join(" · ");

function Boards({ boards }: { boards: NonNullable<Profile["boards"]> }) {
  return (
    <Card title="Leaderboard" sub="Best run on each board">
      <DataTable rows={[...BOARDS]} rowKey={([id]) => id} cols={[
        { label: "Board", text: true, cell: ([, name]) => name }, { label: "Rank", cell: ([id]) => (boards[id].rank ? `#${num(boards[id].rank)} of ${num(boards[id].total)}` : <span className="text-muted">not ranked</span>) },
        { label: "Best", cell: ([id]) => { const b = boards[id]; return !b.rank ? "" : id === "kills" ? num(b.kills ?? 0) : dur(b.time_s ?? 0) + (id === "fastest" && b.curse ? ` · curse ${b.curse}` : ""); } }, { label: "Hero", text: true, cell: ([id]) => (boards[id].hero ? title(boards[id].hero) : "") },
      ]} />
    </Card>
  );
}

function Codex({ codex }: { codex: NonNullable<Device["snapshot"]>["codex"] }) {
  const items = Object.entries(codex.items ?? {}).filter(([, r]) => r.seen).map(([id, r]) => ({ id, kind: "Item", n: r.taken || 0 })), enemies = Object.entries(codex.enemies ?? {}).filter(([, r]) => r.seen).map(([id, r]) => ({ id, kind: "Enemy", n: r.kills || 0 }));
  return (
    <Card title="Codex" sub={`${plural(items.length, "item")} and ${plural(enemies.length, "enemy", "enemies")} discovered`}>
      {items.length + enemies.length ? <DataTable rows={[...items, ...enemies]} pageSize={8} rowKey={(r) => r.kind + r.id} cols={[{ label: "Entry", text: true, by: (r) => codexName(r.id), cell: (r) => codexName(r.id) }, { label: "Kind", text: true, by: (r) => r.kind, cell: (r) => r.kind }, { label: "Picked or killed", by: (r) => r.n, cell: (r) => num(r.n) }]} /> : <Nothing>Nothing discovered yet</Nothing>}
    </Card>
  );
}
