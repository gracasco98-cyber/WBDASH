"use client";
import { useMemo, useState } from "react";
import { usePeriodFilter } from "@/hooks/usePeriodFilter";
import { useProductPerformance } from "@/hooks/useProductPerformance";
import { getDateRangeForPreset } from "@/lib/periodUtils";
import { compareRows, type ComparisonGroupBy } from "@/lib/productsComparison";
import { productsComparePeriod, productsCompareNote, productsPeriodTitle } from "@/lib/productsPeriods";
import { buildPerformanceRows, buildProductsCsv } from "@/components/products/ProductsPerformanceTable";
import ComparisonPanel from "./ComparisonPanel";

interface Props {
  marketplace: string;
  status: string;
  amazonAccountId: string;
  /** Changing it reloads the chosen period (the comparison period is closed). */
  refreshKey: number;
}

function downloadCsv(csv: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/** The home's products table: the period chosen on the tiles, by channel,
 *  product or country, each row over the same row of its comparison period. */
export default function HomeProducts({ marketplace, status, amazonAccountId, refreshKey }: Props) {
  const { state } = usePeriodFilter();
  const [groupBy, setGroupBy] = useState<ComparisonGroupBy>("marketplace");

  const range = useMemo(() => {
    if (state.preset !== "custom") return getDateRangeForPreset(state.preset);
    return state.from && state.to ? { from: state.from, to: state.to } : null;
  }, [state.preset, state.from, state.to]);
  const compareRange = useMemo(
    () => (range ? productsComparePeriod(state.preset, range, state.compareMode) : null),
    [range, state.preset, state.compareMode],
  );

  const current = useProductPerformance({ range, marketplace, status, amazonAccountId, refreshKey });
  const previous = useProductPerformance({ range: compareRange, marketplace, status, amazonAccountId });

  const currentEntries = useMemo(
    () => buildPerformanceRows(groupBy, current.groups, current.shopifyRows),
    [groupBy, current.groups, current.shopifyRows],
  );
  // Only a complete comparison: half-loaded or failed, every row would show
  // a made-up drop to zero.
  const isComparisonReady = compareRange !== null && !previous.isLoading && !previous.hasError;
  const rows = useMemo(
    () =>
      compareRows(
        groupBy,
        currentEntries,
        isComparisonReady ? buildPerformanceRows(groupBy, previous.groups, previous.shopifyRows) : null,
      ),
    [groupBy, currentEntries, isComparisonReady, previous.groups, previous.shopifyRows],
  );

  const retry = () => {
    if (current.hasError) current.reload();
    if (previous.hasError) previous.reload();
  };
  const exportCsv = () => {
    if (!range) return;
    downloadCsv(buildProductsCsv(currentEntries), `prodotti-${range.from}-${range.to}.csv`);
  };

  if (!range) return null;
  return (
    <ComparisonPanel
      title={productsPeriodTitle(state.preset, range)}
      note={productsCompareNote(compareRange)}
      groupBy={groupBy}
      onGroupByChange={setGroupBy}
      rows={rows}
      isLoading={current.isLoading || (compareRange !== null && previous.isLoading)}
      hasError={current.hasError || previous.hasError}
      onRetry={retry}
      onExport={exportCsv}
    />
  );
}
