"use client";
import { RotateCcw } from "lucide-react";
import FilterBar from "./FilterBar";
import GlobalPeriodSelector from "./GlobalPeriodSelector";
import type { SelectedProduct } from "./ProductBIOverview";

interface Props {
  /** The live clock; null until mount, so the server HTML carries no time. */
  now: Date | null;
  marketplace: string;
  setMarketplace: (v: string) => void;
  status: string;
  setStatus: (v: string) => void;
  selectedProduct: SelectedProduct | null;
  onSelectProduct: (product: SelectedProduct | null) => void;
}

/** "venerdì 11 dicembre · ore 16:15:02" */
const dateLine = (now: Date) =>
  `${now.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })} · ore ${now.toLocaleTimeString("it-IT")}`;

/** The home's single heading: title and live date on the left, the filters
 *  on the same row on the right. The period tiles follow right under it. */
export default function OverviewTitleBar({
  now, marketplace, setMarketplace, status, setStatus, selectedProduct, onSelectProduct,
}: Props) {
  const hasFilters = marketplace !== "all" || status !== "all";
  return (
    <section aria-labelledby="overview-title" className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0 px-1">
        <h1 id="overview-title" className="text-lg font-bold tracking-tight text-zinc-100 md:text-xl">
          Panoramica vendite
        </h1>
        <p className="mt-0.5 text-xs tabular-nums text-zinc-500 first-letter:uppercase">
          {now ? dateLine(now) : " "}
        </p>
      </div>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:justify-end">
        <FilterBar
          marketplace={marketplace} setMarketplace={setMarketplace}
          status={status} setStatus={setStatus}
          selectedProduct={selectedProduct}
          onSelectProduct={onSelectProduct}
        />
        <div className="flex items-center gap-2">
          {hasFilters && (
            <button
              type="button"
              onClick={() => { setMarketplace("all"); setStatus("all"); }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-bg-border bg-bg-card px-2.5 py-2 text-[11px] font-medium text-zinc-500 transition-colors hover:border-accent-primary/40 hover:text-accent-primary"
            >
              <RotateCcw size={12} /> Azzera filtri
            </button>
          )}
          <GlobalPeriodSelector />
        </div>
      </div>
    </section>
  );
}
