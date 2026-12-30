import { num, pct } from "@/lib/format";
import type { Upgrade } from "@/lib/names";
import type { Sheet } from "./ui";

type Row = { upgrade: string; level: number; n: number };
export const upgradeSheet = (rows: Row[], names: Upgrade[]): Sheet => ({ cols: ["Upgrade", "Level", "Players"], rows: rows.map((r) => [names.find((u) => u[0] === r.upgrade)?.[1] ?? r.upgrade, r.level, num(r.n)]) });

/**
 * Share of players at each level of each upgrade. A real table, coloured: one hue that fades into the card as the share
 * falls. (bklit's heatmap is a calendar, weeks by weekdays, so it cannot hold this.)
 */
export function UpgradeGrid({ rows, names }: { rows: Row[]; names: Upgrade[] }) {
  const top = Math.max(...names.map((u) => u[2]));
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5" tabIndex={0} role="group" aria-label="Upgrade levels, scrolls sideways">
      <table className="w-full table-fixed border-separate border-spacing-0.5 text-center text-[11px]" style={{ minWidth: 96 + (top + 1) * 34 }}>
        <thead><tr><th scope="col" className="w-24 text-left font-normal text-muted">Level</th>{Array.from({ length: top + 1 }, (_, l) => <th key={l} scope="col" className="font-normal text-muted">{l}</th>)}</tr></thead>
        <tbody>
          {names.map(([id, name, max]) => {
            const own = rows.filter((r) => r.upgrade === id), total = own.reduce((a, r) => a + r.n, 0);
            return (
              <tr key={id}>
                <th scope="row" className="truncate pr-2 text-left text-[13px] font-normal">{name}</th>
                {Array.from({ length: max + 1 }, (_, l) => {
                  const n = own.find((r) => r.level === l)?.n ?? 0, s = total ? n / total : 0;
                  return (
                    <td key={l} title={`${name} level ${l}: ${num(n)} players, ${pct(s)}`} className="h-7 rounded-[4px]"
                      style={{ background: n ? `color-mix(in oklab, var(--c-classic) ${Math.round(14 + s * 86)}%, var(--card))` : "var(--subtle)", color: s > 0.8 ? "#fff" : "var(--ink)" /* 4.5:1 or better up to 80% */ }}>
                      {n ? pct(s).replace(/\.\d/, "") : ""}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
