"use client";
import { useProductPace } from "@/hooks/useProductPace";
import HourlyPaceView from "@/components/dashboard/HourlyPaceView";
import WeekComparisonView from "./WeekComparisonView";

interface Props {
  productId: string;
  marketplace: string; // the variant selected in the product page ("IT", "DE", ...)
}

/** Product page: Amazon sales today vs yesterday (by hour) and week vs last week (by day). */
export default function ProductSalesPace({ productId, marketplace }: Props) {
  const { pace, week, clock, hasAsin, hasError } = useProductPace(productId, marketplace);

  if (hasAsin === false) {
    return (
      <p data-theme="light" className="rounded-xl border border-bg-border bg-bg-card p-4 text-xs text-zinc-500">
        Nessun ASIN collegato per Amazon {marketplace}: non ci sono vendite orarie da mostrare per questa variante.
      </p>
    );
  }
  return (
    // The product page is always light: keep these cards light even when the app theme is dark.
    <div data-theme="light" className="grid gap-5 xl:grid-cols-2">
      <HourlyPaceView pace={pace} clock={clock} hasError={hasError}
        title={`Oggi contro ieri · Amazon ${marketplace}`} titleId="product-pace-today" />
      <WeekComparisonView week={week} hasError={hasError}
        title={`Settimana contro la scorsa · Amazon ${marketplace}`} titleId="product-pace-week" />
    </div>
  );
}
