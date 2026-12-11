import { ChevronRight } from "lucide-react";
import type { ComparedRow, FigureKey } from "@/lib/productsComparison";
import { COMPARISON_COLUMNS, ChangeLine, TagBadge, formatFigure, type ComparisonColumn } from "./parts";

export interface ComparisonSort {
  key: FigureKey;
  direction: "asc" | "desc";
}

interface Props {
  rows: ComparedRow[];
  firstColumn: string;
  openKeys: Set<string>;
  onToggle: (key: string) => void;
  sort: ComparisonSort;
  onSort: (key: FigureKey) => void;
}

/** Desktop table of the approved mockup: a value per cell and, under it, the
 *  comparison figure and the change. Rows with products inside open on click. */
export default function ComparisonTable({ rows, firstColumn, openKeys, onToggle, sort, onSort }: Props) {
  return (
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th scope="col" className="bg-bg-hover/40 px-4 py-2.5 text-left text-[11px] font-semibold text-zinc-500">
              {firstColumn}
            </th>
            {COMPARISON_COLUMNS.map((column) => {
              const isSorted = sort.key === column.key;
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={isSorted ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
                  className="bg-bg-hover/40 px-4 py-2.5 text-right text-[11px] font-semibold text-zinc-500"
                >
                  <button
                    type="button"
                    onClick={() => onSort(column.key)}
                    className={`whitespace-nowrap transition-colors hover:text-zinc-100 ${isSorted ? "text-zinc-100" : ""}`}
                  >
                    {column.label}
                    {isSorted && <span aria-hidden> {sort.direction === "asc" ? "↑" : "↓"}</span>}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isOpen = openKeys.has(row.key);
            const canOpen = row.children.length > 0;
            return [
              <tr
                key={row.key}
                onClick={canOpen ? () => onToggle(row.key) : undefined}
                className={`border-b border-bg-border/70 ${canOpen ? "cursor-pointer hover:bg-bg-hover/40" : ""}`}
              >
                <td className="px-4 py-2.5 align-top">
                  <NameCell row={row} canOpen={canOpen} isOpen={isOpen} />
                </td>
                {COMPARISON_COLUMNS.map((column) => <FigureCell key={column.key} column={column} row={row} />)}
              </tr>,
              ...(isOpen
                ? row.children.map((child) => (
                    <tr key={child.key} className="border-b border-bg-border/50 bg-bg-hover/30">
                      <td className="py-2.5 pl-11 pr-4 align-top">
                        <span className="flex items-center gap-2 font-medium text-zinc-300">
                          {child.tag && <TagBadge tag={child.tag} />}
                          <span className="min-w-0 truncate">{child.label}</span>
                        </span>
                      </td>
                      {COMPARISON_COLUMNS.map((column) => <FigureCell key={column.key} column={column} row={child} />)}
                    </tr>
                  ))
                : []),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}

function NameCell({ row, canOpen, isOpen }: { row: ComparedRow; canOpen: boolean; isOpen: boolean }) {
  const content = (
    <>
      <ChevronRight
        size={13}
        aria-hidden
        className={`shrink-0 text-zinc-500 transition-transform ${isOpen ? "rotate-90" : ""} ${canOpen ? "" : "invisible"}`}
      />
      {row.tag && <TagBadge tag={row.tag} />}
      <span className="min-w-0 truncate">{row.label}</span>
    </>
  );
  // The click is handled by the row: the button gives keyboard and screen
  // reader users the same toggle, and its click bubbles up to the row.
  return canOpen ? (
    <button type="button" aria-expanded={isOpen} className="flex max-w-[260px] items-center gap-2 text-left font-semibold text-zinc-100">
      {content}
    </button>
  ) : (
    <span className="flex max-w-[260px] items-center gap-2 font-semibold text-zinc-100">{content}</span>
  );
}

function FigureCell({ column, row }: { column: ComparisonColumn; row: ComparedRow }) {
  const value = row.current[column.key];
  const isCost = column.kind === "cost" && value !== null && value !== 0;
  return (
    <td className="whitespace-nowrap px-4 py-2.5 text-right align-top tabular-nums">
      <div className={`font-semibold ${isCost ? "text-accent-red" : "text-zinc-100"}`}>
        {column.kind === "pct" && value !== null && (
          <i
            aria-hidden
            className="mr-1.5 inline-block h-1 rounded-sm bg-accent-blue/60 align-middle"
            style={{ width: `${Math.max(2, Math.min(40, value))}px` }}
          />
        )}
        {formatFigure(column.kind, value)}
      </div>
      {row.previous && <ChangeLine column={column} now={row.current} before={row.previous} />}
    </td>
  );
}
