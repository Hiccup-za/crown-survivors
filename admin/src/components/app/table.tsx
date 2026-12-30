import { type ReactNode, useState } from "react";
import { Pagination } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";

export type Col<T> = { label: string; cell: (row: T) => ReactNode; /** sorts by this; the header becomes a button */ by?: (row: T) => number | string; /** left aligned */ text?: boolean; className?: string };
type Sort = { col: number; down: boolean };

export function DataTable<T>({ rows, cols, rowKey, onRow, pageSize, className }: {
  rows: T[]; cols: Col<T>[]; rowKey: (row: T, i: number) => string | number;
  /** a click anywhere on the row; its first cell must hold the link or button that does the same from the keyboard */
  onRow?: (row: T) => void; pageSize?: number; className?: string;
}) {
  const [sort, setSort] = useState<Sort | null>(null), [page, setPage] = useState(1);
  const by = sort && cols[sort.col]?.by;
  const sorted = by ? [...rows].sort((a, b) => { const x = by(a), y = by(b); return (x < y ? -1 : x > y ? 1 : 0) * (sort.down ? -1 : 1); }) : rows;
  const pages = pageSize ? Math.max(1, Math.ceil(rows.length / pageSize)) : 1, at = Math.min(page, pages);
  const shown = pageSize ? sorted.slice((at - 1) * pageSize, at * pageSize) : sorted;
  return (
    <div className={className}>
      <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr>
              {cols.map((c, i) => (
                <th key={c.label} scope="col" aria-sort={sort?.col === i ? (sort.down ? "descending" : "ascending") : undefined}
                  className={cn("border-b border-line py-2 pr-4 text-xs font-medium whitespace-nowrap text-muted last:pr-0", c.text ? "text-left" : "text-right")}>
                  {c.by ? (
                    <button type="button" className="relative cursor-pointer hover:text-ink" onClick={() => { setSort((s) => (s?.col === i ? { col: i, down: !s.down } : { col: i, down: !c.text })); setPage(1); }}>
                      {c.label}<span aria-hidden="true" className="absolute left-full pl-0.5 text-ink">{sort?.col === i ? (sort.down ? "↓" : "↑") : ""}</span>
                    </button>
                  ) : c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={rowKey(r, i)} className={cn("border-b border-line last:border-0", onRow && "cursor-pointer hover:bg-subtle")}
                onClick={onRow && ((e) => { if (!(e.target as Element).closest("a, button")) onRow(r); })}>
                {cols.map((c) => <td key={c.label} className={cn("py-2 pr-4 whitespace-nowrap last:pr-0", c.text ? "text-left" : "text-right", c.className)}>{c.cell(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && <Pagination className="mt-3" page={at} pageCount={pages} onPageChange={setPage} compact />}
    </div>
  );
}
