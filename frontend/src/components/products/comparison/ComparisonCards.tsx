import { ChevronRight } from "lucide-react";
import type { ComparedRow } from "@/lib/productsComparison";
import { variation } from "@/lib/productsComparison";
import { fmtPct } from "@/lib/fmt";
import { TagBadge, formatFigure } from "./parts";

interface Props {
  rows: ComparedRow[];
  openKeys: Set<string>;
  onToggle: (key: string) => void;
}

/** Phone version of the table, as in the mockup: one card per row with the
 *  takings and their change, then units, margin and margin %. */
export default function ComparisonCards({ rows, openKeys, onToggle }: Props) {
  return (
    <ul className="space-y-2 p-2.5 md:hidden">
      {rows.map((row) => {
        const isOpen = openKeys.has(row.key);
        const canOpen = row.children.length > 0;
        const change = row.previous ? variation(row.current.sales, row.previous.sales) : null;
        const header = (
          <>
            <span className="flex min-w-0 items-center gap-2 font-semibold text-zinc-100">
              {canOpen && (
                <ChevronRight size={13} aria-hidden className={`shrink-0 text-zinc-500 transition-transform ${isOpen ? "rotate-90" : ""}`} />
              )}
              {row.tag && <TagBadge tag={row.tag} />}
              <span className="min-w-0 truncate">{row.label}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block font-bold tabular-nums text-zinc-100">{formatFigure("money", row.current.sales, 0)}</span>
              {change !== null && (
                <span
                  className={`mt-0.5 inline-block rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold ${change >= 0 ? "bg-accent-primary/10 text-accent-primary" : "bg-accent-red/10 text-accent-red"}`}
                >
                  {change >= 0 ? "↑" : "↓"} {fmtPct(Math.abs(change))}
                </span>
              )}
            </span>
          </>
        );
        return (
          <li key={row.key} className="rounded-xl border border-bg-border/80 px-3 py-2.5 text-xs">
            {canOpen ? (
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => onToggle(row.key)}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                {header}
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2">{header}</div>
            )}
            <dl className="mt-2 grid grid-cols-3 gap-2">
              <Figure label="Unità" value={formatFigure("count", row.current.units)} />
              <Figure label="Margine" value={formatFigure("money", row.current.netProfit, 0)} />
              <Figure label="Margine %" value={formatFigure("pct", row.current.marginPct)} />
            </dl>
            {isOpen && (
              <ul className="mt-2 border-t border-dashed border-bg-border pt-1.5">
                {row.children.map((child) => (
                  <li key={child.key} className="flex items-center justify-between gap-2 py-1 text-zinc-300">
                    <span className="flex min-w-0 items-center gap-1.5">
                      {child.tag && <TagBadge tag={child.tag} />}
                      <span className="min-w-0 truncate">{child.label}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-zinc-100">
                      {formatFigure("money", child.current.sales, 0)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10.5px] text-zinc-500">{label}</dt>
      <dd className="mt-0.5 text-[13px] font-semibold tabular-nums text-zinc-100">{value}</dd>
    </div>
  );
}
