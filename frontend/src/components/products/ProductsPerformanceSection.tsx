"use client";
import { useMemo, useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import ProductsPerformanceTable, { type GroupBy } from "./ProductsPerformanceTable";
import GlobalPeriodSelector from "@/components/dashboard/GlobalPeriodSelector";
import { usePeriodFilter } from "@/hooks/usePeriodFilter";
import { useAmazonAccount } from "@/hooks/useAmazonAccount";
import { useProductPerformance } from "@/hooks/useProductPerformance";
import { getDateRangeForPreset } from "@/lib/periodUtils";

/** The full products table (every metric, Insight AI, columns, VAT, renames
 *  and moves), over every channel, for the period chosen in the dashboard. */
export default function ProductsPerformanceSection() {
  const { state } = usePeriodFilter();
  const { selectedAccountId } = useAmazonAccount();
  const amazonAccountId = selectedAccountId ?? "ALL";
  const [groupBy, setGroupBy] = useState<GroupBy>("product");

  const range = useMemo(() => {
    if (state.preset !== "custom") return getDateRangeForPreset(state.preset);
    return state.from && state.to ? { from: state.from, to: state.to } : null;
  }, [state.preset, state.from, state.to]);

  const data = useProductPerformance({ range, marketplace: "all", status: "all", amazonAccountId });
  const isEmpty = data.groups.length === 0 && data.shopifyRows.length === 0;

  return (
    <section
      aria-labelledby="products-performance-title"
      className="mt-5 rounded-2xl border border-bg-border bg-bg-card shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-bg-border p-5">
        <div>
          <h2 id="products-performance-title" className="text-base font-bold text-zinc-100">
            Performance per prodotto
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Vendite, costi e margini di ogni prodotto e canale nel periodo scelto, con tutte le metriche
          </p>
        </div>
        <GlobalPeriodSelector />
      </div>
      {data.hasError && (
        <div role="alert" className="flex items-center gap-2 border-b border-bg-border px-5 py-2 text-xs text-accent-red">
          Una parte dei dati non è arrivata.
          <button
            type="button"
            onClick={data.reload}
            className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
          >
            <RotateCcw size={11} /> Riprova
          </button>
        </div>
      )}
      {data.isLoading && isEmpty ? (
        <div className="flex items-center justify-center py-16 text-xs text-zinc-500">
          <Loader2 size={15} className="mr-2 animate-spin" /> Carico le performance…
        </div>
      ) : (
        <div className="p-2 md:p-3">
          <ProductsPerformanceTable
            groups={data.groups}
            groupBy={groupBy}
            onGroupByChange={setGroupBy}
            onRenamed={data.reload}
            onMoved={data.reload}
            onVatRateChanged={data.reload}
            shopifyMarketplaceRows={data.shopifyRows}
            dateRange={range ?? undefined}
            marketplace="all"
            amazonAccountId={amazonAccountId}
          />
        </div>
      )}
    </section>
  );
}
