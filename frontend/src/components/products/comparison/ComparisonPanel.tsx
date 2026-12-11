"use client";
import { useMemo, useState } from "react";
import { Download, RotateCcw } from "lucide-react";
import type { ComparedRow, ComparisonGroupBy, FigureKey } from "@/lib/productsComparison";
import { sortCompared } from "@/lib/productsComparison";
import ComparisonTable, { type ComparisonSort } from "./ComparisonTable";
import ComparisonCards from "./ComparisonCards";

interface Props {
  title: string;
  note: string;
  groupBy: ComparisonGroupBy;
  onGroupByChange: (groupBy: ComparisonGroupBy) => void;
  rows: ComparedRow[];
  isLoading: boolean;
  hasError: boolean;
  onRetry: () => void;
  onExport: () => void;
}

const TABS: { key: ComparisonGroupBy; label: string; firstColumn: string }[] = [
  { key: "marketplace", label: "Canale", firstColumn: "Canale / prodotto" },
  { key: "product", label: "Prodotto", firstColumn: "Prodotto / canale" },
  { key: "paese", label: "Paese", firstColumn: "Paese / canale" },
];

/** The home's products panel, as in the approved mockup: the chosen period
 *  by channel, product or country, each value over its comparison. */
export default function ComparisonPanel({
  title, note, groupBy, onGroupByChange, rows, isLoading, hasError, onRetry, onExport,
}: Props) {
  const [sort, setSort] = useState<ComparisonSort>({ key: "sales", direction: "desc" });
  // null until the user opens or closes a row: then the biggest row is open,
  // so the products inside it show without a click, as in the mockup.
  const [openKeys, setOpenKeys] = useState<Set<string> | null>(null);

  const sorted = useMemo(() => sortCompared(rows, sort.key, sort.direction), [rows, sort]);
  const firstWithProducts = sorted.find((row) => row.children.length > 0);
  const effectiveOpen = openKeys ?? new Set(firstWithProducts ? [firstWithProducts.key] : []);

  const toggle = (key: string) => {
    const next = new Set(effectiveOpen);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setOpenKeys(next);
  };
  const changeSort = (key: FigureKey) =>
    setSort((current) => ({
      key,
      direction: current.key === key && current.direction === "desc" ? "asc" : "desc",
    }));
  const changeGroupBy = (next: ComparisonGroupBy) => {
    setOpenKeys(null);
    onGroupByChange(next);
  };
  const firstColumn = TABS.find((tab) => tab.key === groupBy)?.firstColumn ?? "";

  return (
    <section aria-labelledby="home-products-title" className="rounded-xl border border-bg-border bg-bg-card">
      <div className="flex flex-wrap items-start justify-between gap-3 p-4 pb-3">
        <div className="min-w-0 grow basis-60">
          <h2 id="home-products-title" className="text-sm font-semibold text-zinc-100">{title}</h2>
          <p className="mt-0.5 text-[10.5px] text-zinc-500">{note}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div role="tablist" aria-label="Raggruppa per" className="flex rounded-lg border border-bg-border p-0.5 text-xs">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={groupBy === tab.key}
                onClick={() => changeGroupBy(tab.key)}
                className={`rounded-md px-2.5 py-1 transition-colors ${groupBy === tab.key ? "bg-bg-hover font-medium text-zinc-100" : "text-zinc-500 hover:text-zinc-300"}`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onExport}
            disabled={rows.length === 0}
            className="hidden items-center gap-1.5 rounded-lg border border-bg-border px-2.5 py-1.5 text-xs font-medium text-zinc-500 transition-colors hover:bg-bg-hover hover:text-zinc-100 disabled:opacity-40 sm:inline-flex"
          >
            <Download size={12} /> Esporta
          </button>
        </div>
      </div>

      {hasError && (
        <div role="alert" className="flex items-center gap-2 border-t border-bg-border px-4 py-2 text-[11px] text-accent-red">
          Una parte dei dati non è arrivata: il confronto si vede quando arriva tutto.
          <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 font-medium underline underline-offset-2">
            <RotateCcw size={11} /> Riprova
          </button>
        </div>
      )}

      <div aria-busy={isLoading} className={`border-t border-bg-border transition-opacity duration-200 ${isLoading ? "opacity-40" : ""}`}>
        {sorted.length === 0 ? (
          <p className="px-4 py-10 text-center text-xs text-zinc-500">
            {isLoading ? "Carico i prodotti…" : "Nessuna vendita in questo periodo."}
          </p>
        ) : (
          <>
            <ComparisonTable
              rows={sorted}
              firstColumn={firstColumn}
              openKeys={effectiveOpen}
              onToggle={toggle}
              sort={sort}
              onSort={changeSort}
            />
            <ComparisonCards rows={sorted} openKeys={effectiveOpen} onToggle={toggle} />
          </>
        )}
      </div>
    </section>
  );
}
