"use client";
import { useEffect, useState } from "react";
import { usePeriodFilter } from "@/hooks/usePeriodFilter";
import { useMarketplaceFilter } from "@/hooks/useMarketplaceFilter";
import { useAmazonAccount } from "@/hooks/useAmazonAccount";
import {
  isAmazonChannel,
  amazonChannelCode,
} from "@/components/dashboard/FilterBar";
import type { PeriodPreset } from "@/context/PeriodContext";
import { api } from "@/lib/api";
import type { ProductPerformanceRow } from "@/lib/api";
import { formatDateToIso } from "@/lib/periodUtils";
import { reconcileWithLiveSummary } from "@/lib/periodTileReconcile";
import { getComparePeriod, calculateVariation } from "@/lib/compareUtils";
import { fmtEur, fmtEurNoWrap, dash } from "./MetricRow";
import AdspayCell from "./AdspayCell";
import CalcExplainPopover from "./CalcExplainPopover";
import { buildIncassoExplain, buildMarginExplain, type TileFigures } from "@/lib/periodTileExplain";
import { usePpcBillingCycle } from "@/hooks/usePpcBillingCycle";
import {
  CalendarDays,
  CalendarClock,
  CalendarRange,
  Sparkles,
  History,
  TrendingUp,
  RefreshCw,
  CheckCircle2,
  X,
  ChevronDown,
} from "lucide-react";

type DateRange = { from: string; to: string };
type Tile = {
  id: string;
  preset: PeriodPreset;
  label: string;
  headerBg: string;
  accent: string;
  Icon: typeof CalendarDays;
  /** Marks the "Proiezione mese" tile: its sales/profit are the month-to-date
   *  run-rate projected across the full month, not the raw fetched total. */
  isForecast?: boolean;
  /** When set, this tile always shows a comparison against this fixed range,
   *  independent of the global "Confronto" mode (GlobalPeriodSelector) —
   *  used by the monthly set, where every tile has one natural predecessor
   *  to compare against (Oggi vs Ieri, Mese in corso vs lo stesso numero di
   *  giorni del mese scorso, ...). */
  fixedCompareRange?: (current: DateRange) => DateRange | null;
};
type TileSetKey = "days" | "monthly";

function daysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

const TILE_SETS: Record<TileSetKey, Tile[]> = {
  days: [
    {
      id: "today",
      preset: "today",
      label: "Oggi",
      headerBg: "#edf5ff",
      accent: "#2a78d6",
      Icon: CalendarDays,
    },
    {
      id: "yesterday",
      preset: "yesterday",
      label: "Ieri",
      headerBg: "#fff7e6",
      accent: "#d89000",
      Icon: History,
    },
    {
      id: "last7",
      preset: "last7",
      label: "7 giorni",
      headerBg: "#eaf8f2",
      accent: "#059669",
      Icon: CalendarRange,
    },
    {
      id: "last14",
      preset: "last14",
      label: "14 giorni",
      headerBg: "#f3effe",
      accent: "#7c3aed",
      Icon: CalendarClock,
    },
    {
      id: "last30",
      preset: "last30",
      label: "30 giorni",
      headerBg: "#edf5ff",
      accent: "#2a78d6",
      Icon: Sparkles,
    },
  ],
  monthly: [
    {
      id: "today",
      preset: "today",
      label: "Oggi",
      headerBg: "#edf5ff",
      accent: "#2a78d6",
      Icon: CalendarDays,
      fixedCompareRange: () => presetDateRange("yesterday"),
    },
    {
      id: "yesterday",
      preset: "yesterday",
      label: "Ieri",
      headerBg: "#fff7e6",
      accent: "#d89000",
      Icon: History,
      fixedCompareRange: () => {
        const today = new Date();
        const dayBeforeYesterday = new Date(
          today.getFullYear(),
          today.getMonth(),
          today.getDate() - 2,
        );
        return {
          from: formatDateToIso(dayBeforeYesterday),
          to: formatDateToIso(dayBeforeYesterday),
        };
      },
    },
    {
      id: "month_to_date",
      preset: "month_to_date",
      label: "Mese in corso",
      headerBg: "#eaf8f2",
      accent: "#059669",
      Icon: CalendarRange,
      fixedCompareRange: () => {
        const today = new Date();
        const firstOfLastMonth = new Date(
          today.getFullYear(),
          today.getMonth() - 1,
          1,
        );
        const sameDayCountLastMonth = new Date(
          today.getFullYear(),
          today.getMonth() - 1,
          today.getDate(),
        );
        return {
          from: formatDateToIso(firstOfLastMonth),
          to: formatDateToIso(sameDayCountLastMonth),
        };
      },
    },
    {
      id: "forecast",
      preset: "month_to_date",
      label: "Proiezione mese",
      headerBg: "#f3effe",
      accent: "#7c3aed",
      Icon: TrendingUp,
      isForecast: true,
      fixedCompareRange: () => presetDateRange("last_month"),
    },
    {
      id: "last_month",
      preset: "last_month",
      label: "Mese scorso",
      headerBg: "#edf5ff",
      accent: "#2a78d6",
      Icon: Sparkles,
      fixedCompareRange: () => {
        const today = new Date();
        const firstOfMonthBeforeLast = new Date(
          today.getFullYear(),
          today.getMonth() - 2,
          1,
        );
        const lastOfMonthBeforeLast = new Date(
          today.getFullYear(),
          today.getMonth() - 1,
          0,
        );
        return {
          from: formatDateToIso(firstOfMonthBeforeLast),
          to: formatDateToIso(lastOfMonthBeforeLast),
        };
      },
    },
  ],
};

function presetDateRange(preset: PeriodPreset): { from: string; to: string } {
  const today = new Date();
  const daysAgo = (n: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - n);
    return d;
  };
  switch (preset) {
    case "today":
      return { from: formatDateToIso(today), to: formatDateToIso(today) };
    case "yesterday":
      return {
        from: formatDateToIso(daysAgo(1)),
        to: formatDateToIso(daysAgo(1)),
      };
    case "last7":
      return { from: formatDateToIso(daysAgo(6)), to: formatDateToIso(today) };
    case "last14":
      return { from: formatDateToIso(daysAgo(13)), to: formatDateToIso(today) };
    case "last30":
      return { from: formatDateToIso(daysAgo(29)), to: formatDateToIso(today) };
    case "month_to_date":
      return {
        from: formatDateToIso(
          new Date(today.getFullYear(), today.getMonth(), 1),
        ),
        to: formatDateToIso(today),
      };
    case "last_month":
      return {
        from: formatDateToIso(
          new Date(today.getFullYear(), today.getMonth() - 1, 1),
        ),
        to: formatDateToIso(new Date(today.getFullYear(), today.getMonth(), 0)),
      };
    default:
      return { from: formatDateToIso(today), to: formatDateToIso(today) };
  }
}

function tileDateLabel(tile: Tile): string {
  const { preset, isForecast } = tile;
  const format = (value: string) =>
    new Date(`${value}T12:00:00`).toLocaleDateString("it-IT", {
      day: "numeric",
      month: "short",
    });
  if (isForecast) {
    // The forecast projects across the whole month, not just the
    // month-to-date range its data comes from — show the full month's span.
    const today = new Date();
    const from = formatDateToIso(
      new Date(today.getFullYear(), today.getMonth(), 1),
    );
    const to = formatDateToIso(
      new Date(today.getFullYear(), today.getMonth() + 1, 0),
    );
    return `${format(from)} – ${format(to)} (stima)`;
  }
  const { from, to } = presetDateRange(preset);
  if (preset === "today") return `Oggi · ${format(to)}`;
  if (preset === "yesterday") return `Ieri · ${format(to)}`;
  return `${format(from)} – ${format(to)}`;
}

function VariationBadge({
  variation,
  dark,
}: {
  variation: { percentage: number; isPositive: boolean } | null;
  dark?: boolean;
}) {
  if (!variation) {
    return (
      <span
        className={`rounded-full px-1.5 py-0.5 text-[9px] font-medium tracking-normal ${dark ? "bg-bg-hover normal-case text-zinc-500" : "bg-white/70 text-zinc-500"}`}
      >
        —
      </span>
    );
  }
  return (
    <span
      className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold tracking-normal ${dark ? "normal-case" : ""} ${
        variation.isPositive
          ? "bg-emerald-500/15 text-emerald-600"
          : "bg-red-500/15 text-red-600"
      }`}
    >
      {variation.isPositive ? "+" : ""}
      {variation.percentage.toFixed(1)}%
    </span>
  );
}

function AcosStatusDot({ realAcos }: { realAcos: number | null | undefined }) {
  if (realAcos == null || !Number.isFinite(realAcos)) return null;

  const isHealthy = realAcos < 0.10;
  const percentage = (realAcos * 100).toLocaleString("it-IT", { useGrouping: "always",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const status = isHealthy ? "sotto il 10%" : "almeno il 10%";
  const label = `Amazon Real ACOS ${percentage}%: ${status}`;

  return (
    <span
      role="status"
      aria-label={label}
      title={label}
      className={`ml-auto h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/70 ${
        isHealthy ? "bg-emerald-500" : "bg-red-500"
      }`}
    />
  );
}

/** Plain SVG polyline — the whole daily trend for a multi-day tile is a
 *  handful of points, not worth pulling in a charting library for. */
function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const w = 100, h = 24;
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * w},${h - ((v - min) / range) * h}`)
    .join(" ");
  return (
    <svg data-sparkline width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="block">
      <polyline points={points} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Exported for direct unit testing: the hasRealFees / hasRealCogs / hasStockData
 *  flags it computes are not surfaced in this component's UI, so they are
 *  otherwise unobservable. */
export function sumAggregate(
  rows: ProductPerformanceRow[],
): ProductPerformanceRow | null {
  if (rows.length === 0) return null;
  // Explicit zeroed initial value — reduce() without one uses rows[0] as the
  // seed and silently leaves every field it doesn't touch at row 0's value
  // instead of summing it, which is wrong for a multi-row aggregate.
  const base = rows.reduce(
    (acc, r) => ({
      units: acc.units + r.units,
      sales: acc.sales + r.sales,
      promo: acc.promo + r.promo,
      refundsAmount: acc.refundsAmount + r.refundsAmount,
      refundsCount: acc.refundsCount + r.refundsCount,
      amazonFees: acc.amazonFees + r.amazonFees,
      cogs: acc.cogs + r.cogs,
      stock: acc.stock + r.stock,
      grossProfit: acc.grossProfit + r.grossProfit,
      netProfit: acc.netProfit + r.netProfit,
      estimatedPayout: acc.estimatedPayout + r.estimatedPayout,
      vatAmount: acc.vatAmount + (r.vatAmount ?? 0),
      vatEstimated: acc.vatEstimated || Boolean(r.vatEstimated),
      adsSpend:
        r.adsSpend !== null ? (acc.adsSpend ?? 0) + r.adsSpend : acc.adsSpend,
      // AND-logic with a `true` seed, matching resolveProductPerformance's
      // aggregate and ProductsPerformanceTable's buildRowsByMarketplace: the
      // total only claims "verified" when EVERY contributing product is. OR-logic
      // inverts exactly the safeguard these flags exist to provide.
      hasRealFees: acc.hasRealFees && r.hasRealFees,
      hasRealCogs: acc.hasRealCogs && r.hasRealCogs,
      hasStockData: acc.hasStockData && r.hasStockData,
    }),
    {
      units: 0,
      sales: 0,
      promo: 0,
      refundsAmount: 0,
      refundsCount: 0,
      amazonFees: 0,
      cogs: 0,
      stock: 0,
      grossProfit: 0,
      netProfit: 0,
      estimatedPayout: 0,
      vatAmount: 0,
      vatEstimated: false,
      adsSpend: null as number | null,
      hasRealFees: true,
      hasRealCogs: true,
      hasStockData: true,
    },
  );
  return {
    identifierId: "",
    asin: "",
    marketplace: "ALL",
    sku: null,
    bsr: null,
    ...base,
    refundPct: base.sales > 0 ? base.refundsAmount / base.sales : 0,
    realAcos:
      base.adsSpend !== null && base.sales > 0
        ? base.adsSpend / base.sales
        : null,
    margin: base.sales > 0 ? base.netProfit / base.sales : 0,
    roi: base.cogs > 0 ? base.netProfit / base.cogs : 0,
    avgSellingPrice: base.units > 0 ? base.sales / base.units : 0,
  };
}

export default function PeriodTiles() {
  const { selectedAccountId } = useAmazonAccount();
  const { state, setPreset } = usePeriodFilter();
  const [tileSet, setTileSet] = useState<TileSetKey>("days");
  const activeTiles = TILE_SETS[tileSet];
  const { marketplace: globalMarketplace } = useMarketplaceFilter();
  // Same translation the home page applies before hitting the product-performance
  // endpoint: only Amazon channels narrow the scope, everything else is "all".
  const productMarketplace = isAmazonChannel(globalMarketplace)
    ? (amazonChannelCode(globalMarketplace) ?? "all")
    : globalMarketplace.startsWith("REDCARE_")
      ? globalMarketplace
      : "all";
  // Keyed by tile.id, not tile.preset — the monthly set's "Proiezione mese"
  // tile shares its preset (month_to_date) with "Mese in corso" but needs
  // its own comparison target, so preset alone is no longer a unique key.
  const [totals, setTotals] = useState<
    Record<string, ProductPerformanceRow | null>
  >({});
  // Shopify (Redcare/Temu/eBay/...) contribution to the tiles. Redcare Ads are
  // marketplace/day costs; fee and shipping are calculated from live orders.
  const [shopifyTotals, setShopifyTotals] = useState<
    Record<
      string,
      { sales: number; units: number; netProfit: number; adSpend: number; vatAmount: number; redcareFee: number; redcareShippingCost: number; redcareCogs: number; refunds: number; refundCount: number }
    >
  >({});
  // Redcare Ads and orders can arrive after the page was opened. Refresh the
  // marketplace slice periodically so today's VAT, spend and margin are not
  // frozen at the initial render.
  const [liveTick, setLiveTick] = useState(0);
  const [manualRefresh, setManualRefresh] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [breakdown, setBreakdown] = useState<{
    label: string; sales: number; profit: number; amazonFees: number;
    redcareFee: number; redcareShippingCost: number; ads: number; cogs: number; vat: number;
    refunds: number; units: number;
  } | null>(null);
  const [showFeeDetails, setShowFeeDetails] = useState(false);
  useEffect(() => {
    const refresh = () => setLiveTick((tick) => tick + 1);
    window.addEventListener("wbdash:refresh-period-tiles", refresh);
    // Safety net when an SSE connection is temporarily unavailable.
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      window.removeEventListener("wbdash:refresh-period-tiles", refresh);
      window.clearInterval(timer);
    };
  }, []);
  // Populated for any tile that needs a comparison: either the global
  // "Confronto" mode (GlobalPeriodSelector) for the daily set, or a tile's
  // own fixedCompareRange for the monthly set (always on, e.g. "Oggi" vs
  // "Ieri"), fetched additively alongside its own range.
  const [compareTotals, setCompareTotals] = useState<
    Record<string, ProductPerformanceRow | null>
  >({});
  // Main dashboard default: when the user hasn't drilled into one specific
  // Amazon account, sum every active account instead of leaving the tiles
  // empty (the backend otherwise refuses to guess which account to show —
  // see amazon-account.middleware.ts). Picking one account from the
  // selector still narrows these tiles to just that account.
  const amazonAccountId = selectedAccountId ?? "ALL";
  const { primary: primaryPpcCycle } = usePpcBillingCycle(amazonAccountId, `${manualRefresh}-${liveTick}`);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const results = await Promise.all(
          activeTiles.map(async ({ id, preset }) => {
            const { from, to } = presetDateRange(preset);
            const [performance, financial] = await Promise.all([
              api.productPerformance.get({
                marketplace: productMarketplace,
                from,
                to,
                amazonAccountId,
              }),
              typeof api.amazon?.summary === "function"
                ? api.amazon.summary({
                    filter: "custom",
                    from,
                    to,
                    amazonAccountId,
                    ...(productMarketplace !== "all"
                      ? { marketplace: productMarketplace }
                      : {}),
                  }).catch(() => null)
                : Promise.resolve(null),
            ]);
            const rowsAggregate = sumAggregate(performance.groups.map((g) => g.aggregate));
            // Product rows depend on the asynchronous orders report, while the
            // summary replaces today's stale report slice with Amazon's live
            // Sales API total. Use that authoritative total for the card's
            // revenue, units and refunds, and carry the difference into VAT,
            // fees, COGS and the margin so the card's items still add up.
            const aggregate = rowsAggregate && financial
              ? reconcileWithLiveSummary(rowsAggregate, financial)
              : rowsAggregate;
            return [id, aggregate] as const;
          }),
        );
        if (!cancelled) {
          setTotals(Object.fromEntries(results));
          setLastUpdated(new Date());
          setRefreshing(false);
        }
      } catch (err) {
        if (!cancelled)
          console.error("[PeriodTiles] Failed to load period tiles:", err);
        if (!cancelled) setRefreshing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [productMarketplace, amazonAccountId, activeTiles, manualRefresh, liveTick]);

  useEffect(() => {
    // Hidden when an Amazon-specific channel is selected, matching the same
    // "solo canale Amazon" scoping the home page's other Shopify fetches use.
    if (isAmazonChannel(globalMarketplace)) {
      setShopifyTotals({});
      return;
    }
    const shopifyMarketplace =
      globalMarketplace === "all" ? undefined : globalMarketplace;
    let cancelled = false;
    (async () => {
      try {
        const results = await Promise.all(
          activeTiles.map(async ({ id, preset }) => {
            // Reuse the exact same browser-resolved from/to the Amazon fetch
            // above uses (presetDateRange), instead of sending just the
            // preset name and letting the server resolve "today" on its own
            // clock — two independently-resolved "today"s can disagree right
            // at a day boundary, attributing this card's combined profit
            // figure to the wrong calendar day (see PeriodTiles.test.tsx).
            const { from, to } = presetDateRange(preset);
            const productResult = await api.products({
              filter: "custom",
              from,
              to,
              ...(shopifyMarketplace
                ? { marketplace: shopifyMarketplace }
                : {}),
            });

            // Redcare Ads are stored as daily, marketplace-specific costs.
            // Read that source explicitly for the tiles instead of relying only
            // on the aggregate /api/products KPI (which may be served from a
            // stale deployment or an older response shape).  A selected
            // Redcare channel is scoped to itself; the unfiltered dashboard
            // includes both Redcare IT and DE.  Other Shopify channels must not
            // inherit Redcare costs.
            const canLoadRedcareAds =
              globalMarketplace === "all" ||
              globalMarketplace === "REDCARE_IT" ||
              globalMarketplace === "REDCARE_DE";
            let directAdSpend: number | null = null;
            const listAdSpend = api.marketingRedcare?.listAdSpend;
            if (canLoadRedcareAds && listAdSpend) {
              try {
                const adResult = await listAdSpend({
                  from,
                  to,
                  ...(globalMarketplace === "REDCARE_IT" ||
                  globalMarketplace === "REDCARE_DE"
                    ? { marketplace: globalMarketplace }
                    : {}),
                });
                directAdSpend = Number(adResult.total);
              } catch {
                // Keep the aggregate KPI fallback below when the dedicated
                // endpoint is temporarily unavailable.
              }
            }

            const { products, kpis } = productResult;
            const reportedAdSpend =
              directAdSpend ?? kpis.redcareAdSpend ?? kpis.totalAdSpend ?? 0;
            const netProfit =
              directAdSpend === null
                ? kpis.totalNet
                : kpis.totalNet +
                  (kpis.redcareAdSpend ?? kpis.totalAdSpend ?? 0) -
                  directAdSpend;
            return [
              id,
              {
                // Use the order-level KPI for revenue so the card includes the
                // same Shopify/Redcare population as the dashboard summary
                // (shipping/discount adjustments and test-order exclusion).
                sales: kpis.totalGross,
                units: products.reduce((s, p) => s + p.unitsSold, 0),
                netProfit,
                adSpend: reportedAdSpend,
                vatAmount: Number(kpis.redcareVat ?? 0),
                redcareFee: Number(kpis.redcareFee ?? 0),
                redcareShippingCost: Number(kpis.redcareShippingCost ?? 0),
                redcareCogs: Number(kpis.redcareCogs ?? 0),
                refunds: Number(kpis.totalRefunds ?? 0),
                refundCount: Number(kpis.totalRefundCount ?? 0),
              },
            ] as const;
          }),
        );
        if (!cancelled) {
          setShopifyTotals(Object.fromEntries(results));
          setLastUpdated(new Date());
          setRefreshing(false);
        }
      } catch (err) {
        if (!cancelled)
          console.error("[PeriodTiles] Failed to load Shopify totals:", err);
        if (!cancelled) setRefreshing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [globalMarketplace, activeTiles, liveTick, manualRefresh]);

  useEffect(() => {
    const tilesNeedingCompare = activeTiles.filter(
      (t) => t.fixedCompareRange || state.compareMode !== "none",
    );
    if (tilesNeedingCompare.length === 0) {
      setCompareTotals({});
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const results = await Promise.all(
          tilesNeedingCompare.map(async ({ id, preset, fixedCompareRange }) => {
            const current = presetDateRange(preset);
            const compare = fixedCompareRange
              ? fixedCompareRange(current)
              : getComparePeriod(state.compareMode, current);
            if (!compare) return [id, null] as const;
            const { groups } = await api.productPerformance.get({
              marketplace: productMarketplace,
              from: compare.from,
              to: compare.to,
              amazonAccountId,
            });
            return [id, sumAggregate(groups.map((g) => g.aggregate))] as const;
          }),
        );
        if (!cancelled) setCompareTotals(Object.fromEntries(results));
      } catch (err) {
        if (!cancelled)
          console.error("[PeriodTiles] Failed to load comparison totals:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [productMarketplace, amazonAccountId, state.compareMode, activeTiles]);

  // Daily revenue trend for multi-day tiles only — a single-day tile (Oggi,
  // Ieri) has nothing to draw a line across. Amazon-only (this endpoint has
  // no Shopify equivalent), same tradeoff as the comparison badges above.
  const [sparklines, setSparklines] = useState<Record<string, number[]>>({});
  useEffect(() => {
    const multiDayTiles = activeTiles.filter((t) => {
      const { from, to } = presetDateRange(t.preset);
      return from !== to;
    });
    if (multiDayTiles.length === 0) { setSparklines({}); return; }
    let cancelled = false;
    (async () => {
      try {
        const results = await Promise.all(
          multiDayTiles.map(async ({ id, preset }) => {
            const { from, to } = presetDateRange(preset);
            const points = await api.amazon.timeseries({ marketplace: productMarketplace, from, to });
            return [id, points.map((p) => p.revenue)] as const;
          })
        );
        if (!cancelled) setSparklines(Object.fromEntries(results));
      } catch (err) {
        if (!cancelled) console.error("[PeriodTiles] Failed to load sparklines:", err);
      }
    })();
    return () => { cancelled = true; };
  }, [productMarketplace, activeTiles]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 px-1 pb-0.5">
        <div className="flex min-w-0 items-center gap-1.5 text-[10px] text-zinc-500">
          <CheckCircle2 size={13} className={refreshing ? "text-amber-500" : "text-emerald-500"} />
          <span className="truncate">
            {refreshing
              ? "Aggiornamento in corso…"
              : lastUpdated
                ? `Dati aggiornati alle ${lastUpdated.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`
                : "In attesa di sincronizzazione"}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label="Aggiorna dati"
            title="Aggiorna dati"
            onClick={() => {
              setRefreshing(true);
              setManualRefresh((value) => value + 1);
            }}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-bg-hover hover:text-accent-primary"
          >
            <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
          </button>
          <button
            type="button"
            onClick={() => setTileSet("days")}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors ${
              tileSet === "days"
                ? "bg-accent-primary/15 text-accent-primary"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            Giornaliero
          </button>
          <button
            type="button"
            onClick={() => setTileSet("monthly")}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors ${
              tileSet === "monthly"
                ? "bg-accent-primary/15 text-accent-primary"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            Mensile
          </button>
        </div>
      </div>
      <div className="flex w-full snap-x snap-mandatory gap-2.5 overflow-x-auto px-0.5 pb-2 scrollbar-hide sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible lg:grid-cols-5">
        {activeTiles.map((tile) => {
          const { id, preset, label, headerBg, accent, Icon, isForecast } =
            tile;
          const rawTotalRow = totals[id];
          const rawShopifyRow = shopifyTotals[id];
          // "Proiezione mese": linearly projects the month-to-date run-rate
          // across the full month (mtd / giorni trascorsi * giorni nel mese) —
          // a naive run-rate forecast, not a seasonally-adjusted model.
          const today = new Date();
          const forecastMultiplier = isForecast
            ? daysInMonth(today.getFullYear(), today.getMonth()) /
              today.getDate()
            : 1;
          const scaleAmazonRow = (
            row: ProductPerformanceRow | null | undefined,
          ) => {
            if (!row || forecastMultiplier === 1) return row;
            return {
              ...row,
              sales: row.sales * forecastMultiplier,
              units: Math.round(row.units * forecastMultiplier),
              refundsCount: Math.round(row.refundsCount * forecastMultiplier),
              amazonFees: row.amazonFees * forecastMultiplier,
              cogs: row.cogs * forecastMultiplier,
              netProfit: row.netProfit * forecastMultiplier,
              estimatedPayout: row.estimatedPayout * forecastMultiplier,
              vatAmount: (row.vatAmount ?? 0) * forecastMultiplier,
              adsSpend:
                row.adsSpend !== null
                  ? row.adsSpend * forecastMultiplier
                  : null,
            };
          };
          const scaleShopifyRow = (row: typeof rawShopifyRow) => {
            if (!row || forecastMultiplier === 1) return row;
            return {
              sales: row.sales * forecastMultiplier,
              units: Math.round(row.units * forecastMultiplier),
              netProfit: row.netProfit * forecastMultiplier,
              adSpend: row.adSpend * forecastMultiplier,
              vatAmount: row.vatAmount * forecastMultiplier,
              redcareFee: row.redcareFee * forecastMultiplier,
              redcareShippingCost: row.redcareShippingCost * forecastMultiplier,
              redcareCogs: row.redcareCogs * forecastMultiplier,
              refunds: row.refunds * forecastMultiplier,
              refundCount: Math.round(row.refundCount * forecastMultiplier),
            };
          };
          const totalRow = scaleAmazonRow(rawTotalRow);
          const shopifyRow = scaleShopifyRow(rawShopifyRow);
          const hasAny = totalRow != null || shopifyRow != null;
          const combinedSales =
            (totalRow?.sales ?? 0) + (shopifyRow?.sales ?? 0);
          const combinedUnits =
            (totalRow?.units ?? 0) + (shopifyRow?.units ?? 0);
          const combinedNetProfit =
            (totalRow?.netProfit ?? 0) + (shopifyRow?.netProfit ?? 0);
          const combinedAdSpend =
            (totalRow?.adsSpend ?? 0) + (shopifyRow?.adSpend ?? 0);
          const combinedVat =
            (totalRow?.vatAmount ?? 0) + (shopifyRow?.vatAmount ?? 0);
          const combinedRefunds =
            (totalRow?.refundsAmount ?? 0) + (shopifyRow?.refunds ?? 0);
          const combinedRefundCount =
            (totalRow?.refundsCount ?? 0) + (shopifyRow?.refundCount ?? 0);
          const vatLabel =
            globalMarketplace === "REDCARE_IT"
              ? "IVA Redcare"
              : isAmazonChannel(globalMarketplace)
                ? "IVA Amazon"
                : "VAT totale";
          const vatDisplay =
            globalMarketplace === "REDCARE_IT"
              ? shopifyRow?.vatAmount ?? 0
              : isAmazonChannel(globalMarketplace)
                ? totalRow?.vatAmount ?? 0
                : combinedVat;
          const vatIsEstimated = isAmazonChannel(globalMarketplace) && Boolean(totalRow?.vatEstimated);
          const combinedCosts =
            (totalRow?.amazonFees ?? 0) +
            (totalRow?.cogs ?? 0) +
            combinedAdSpend +
            (shopifyRow?.redcareFee ?? 0) +
            (shopifyRow?.redcareShippingCost ?? 0) +
            (shopifyRow?.redcareCogs ?? 0);
          const tileFigures: TileFigures = {
            amazon: totalRow ? {
              sales: totalRow.sales, units: totalRow.units,
              refunds: totalRow.refundsAmount, refundsCount: totalRow.refundsCount,
              vat: totalRow.vatAmount ?? 0, fees: totalRow.amazonFees, feesEstimated: !totalRow.hasRealFees,
              cogs: totalRow.cogs, ads: totalRow.adsSpend ?? 0,
            } : undefined,
            other: shopifyRow ? {
              sales: shopifyRow.sales, units: shopifyRow.units,
              refunds: shopifyRow.refunds, refundCount: shopifyRow.refundCount,
              vat: shopifyRow.vatAmount, fee: shopifyRow.redcareFee, shipping: shopifyRow.redcareShippingCost,
              cogs: shopifyRow.redcareCogs, ads: shopifyRow.adSpend,
            } : undefined,
            netProfit: combinedNetProfit,
          };
          const active = state.preset === preset;
          const showAdspay = id === "today" && !globalMarketplace.startsWith("REDCARE_");
          // Amazon-only on both sides (no Shopify comparison fetch, to keep
          // this addition to a single extra request per tile) — close enough
          // for a directional badge, not meant to be penny-accurate. The
          // monthly set's fixedCompareRange tiles always compare regardless
          // of the global "Confronto" mode.
          const compareRow =
            tile.fixedCompareRange || state.compareMode !== "none"
              ? compareTotals[id]
              : undefined;
          const salesVariation = compareRow
            ? calculateVariation(totalRow?.sales ?? 0, compareRow.sales)
            : null;
          const profitVariation = compareRow
            ? calculateVariation(totalRow?.netProfit ?? 0, compareRow.netProfit)
            : null;
          return (
            <button
              key={id}
              aria-label={label}
              aria-pressed={active}
              onClick={() => setPreset(preset)}
              className={`group h-auto min-h-0 w-[255px] shrink-0 snap-start [container-type:inline-size] text-left rounded-[13px] overflow-hidden p-0 cursor-pointer border transition-all bg-bg-card shadow-sm hover:shadow-md hover:-translate-y-0.5 flex flex-col sm:w-auto sm:min-w-0 sm:shrink ${
                active ? "border-accent-primary shadow-sm" : "border-bg-border"
              }`}
            >
              <div
                className="w-full px-3 py-2 border-t-2 border-b border-bg-border/70"
                style={{ backgroundColor: headerBg, borderTopColor: accent }}
              >
                <div
                  className="flex items-center gap-2 font-semibold text-[10px] uppercase tracking-[0.12em]"
                  style={{ color: accent }}
                >
                  <span className="hidden sm:inline-flex h-6 w-6 items-center justify-center rounded-md bg-white/70 border border-white/80">
                    <Icon size={13} strokeWidth={2.2} />
                  </span>
                  <span className="min-w-0 leading-snug">{tileDateLabel(tile)}</span>
                  <AcosStatusDot realAcos={totalRow?.realAcos} />
                </div>
              </div>
              <div className="flex w-full flex-none flex-col gap-2 px-2.5 py-2.5">
                <CalcExplainPopover explain={buildIncassoExplain(tileFigures)}>
                <div className="rounded-[9px] border border-bg-border/70 bg-accent-blue/10 px-2.5 py-2.5">
                  <div
                    className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.1em]"
                    style={{ color: accent }}
                  >
                    <span>Incasso (IVA incl.)</span>
                    <VariationBadge variation={salesVariation} />
                  </div>
                  {/* Scales with the tile (cqw) instead of splitting "€" from the amount. */}
                  <div className="text-[length:clamp(12px,10cqw,22px)] leading-tight font-bold text-zinc-100 tabular-nums mt-1 whitespace-nowrap">
                    {hasAny ? fmtEurNoWrap(combinedSales) : "—"}
                  </div>
                  <div className="flex justify-between mt-1 text-[10px] text-zinc-500">
                    <span>
                      {hasAny ? `${combinedRefundCount} resi` : "—"}
                    </span>
                    <span>{hasAny ? `${combinedUnits} unità` : "—"}</span>
                  </div>
                  {sparklines[id] && <div className="mt-1.5"><Sparkline values={sparklines[id]} color={accent} /></div>}
                </div>
                </CalcExplainPopover>
                <CalcExplainPopover explain={buildMarginExplain(tileFigures)}>
                <div className="rounded-[9px] border border-bg-border/70 bg-bg-hover/30 px-2.5 py-2.5">
                  <div className="flex items-center justify-between text-zinc-500 text-[10px] uppercase tracking-[0.08em]">
                    <span>Margine pulito</span>
                    <VariationBadge variation={profitVariation} dark />
                  </div>
                  <div
                    className={`text-[length:clamp(12px,8cqw,17px)] font-bold tabular-nums mt-1 whitespace-nowrap ${combinedNetProfit < 0 ? "text-accent-red" : "text-accent-primary"}`}
                  >
                    {hasAny ? fmtEurNoWrap(combinedNetProfit) : "—"}
                  </div>
                </div>
                </CalcExplainPopover>
                {/* auto-fit: Costi | IVA side by side only when the tile has room, stacked otherwise. */}
                <div className="grid grid-cols-[repeat(auto-fit,minmax(4.25rem,1fr))] gap-2">
                  <div className="rounded-[9px] border border-bg-border/70 bg-bg-hover/30 px-2.5 py-2">
                    <div className="text-[9px] uppercase tracking-[0.08em] text-zinc-500">
                      Costi
                    </div>
                    <div className="text-[11px] font-semibold tabular-nums text-zinc-300">
                      {hasAny ? fmtEurNoWrap(combinedCosts) : "—"}
                    </div>
                  </div>
                  {showAdspay && primaryPpcCycle && (
                    // Full row under Costi | IVA: half a tile is too narrow
                    // for the threshold score on 5-column desktops.
                    <div className="order-last col-span-full">
                      <AdspayCell cycle={primaryPpcCycle} />
                    </div>
                  )}
                  <div className="rounded-[9px] border border-bg-border/70 bg-bg-hover/30 px-2.5 py-2">
                    <div className="text-[9px] uppercase tracking-[0.08em] text-zinc-500">
                      {vatLabel}{vatIsEstimated ? " (stima)" : ""}
                    </div>
                    <div className="text-[11px] font-semibold tabular-nums text-zinc-300">
                      {hasAny ? fmtEurNoWrap(vatDisplay) : "—"}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(4rem,1fr))] gap-x-3 gap-y-2 text-[11px] px-0.5">
                  <div>
                    <div className="text-zinc-500 text-[10px]">Unità</div>
                    <div className="text-zinc-300 tabular-nums">
                      {hasAny ? combinedUnits : "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-500 text-[10px]">Resi</div>
                    <div className="text-zinc-300 tabular-nums">
                      {hasAny ? combinedRefundCount : "—"}
                    </div>
                  </div>
                  <div className="pt-1.5 border-t border-bg-border">
                    <div className="text-zinc-500 text-[10px]">Ads</div>
                    <div className="text-zinc-300 tabular-nums">
                      {hasAny ? dash(combinedAdSpend, fmtEurNoWrap) : "—"}
                    </div>
                  </div>
                  <div className="pt-1.5 border-t border-bg-border">
                    <div className="text-zinc-500 text-[10px]">
                      Payout Amazon
                    </div>
                    <div className="text-zinc-300 tabular-nums">
                      {totalRow ? fmtEurNoWrap(totalRow.estimatedPayout) : "—"}
                    </div>
                  </div>
                  <div>
                    {globalMarketplace === "all" ? (
                      <div className="space-y-1">
                        {totalRow || shopifyRow ? (
                          <>
                            {totalRow && <div>
                              <div className="text-zinc-500 text-[10px]">Fee Amazon</div>
                              <div className="text-zinc-300 tabular-nums">{fmtEurNoWrap(totalRow.amazonFees)}</div>
                            </div>}
                            {shopifyRow && <div>
                              <div className="text-zinc-500 text-[10px]">Fee Redcare (15%)</div>
                              <div className="text-zinc-300 tabular-nums">{fmtEurNoWrap(shopifyRow.redcareFee)}</div>
                            </div>}
                          </>
                        ) : <div className="text-zinc-300 tabular-nums">—</div>}
                      </div>
                    ) : (
                      <>
                        <div className="text-zinc-500 text-[10px]">
                          {globalMarketplace === "REDCARE_IT" ? "Fee Redcare (15%)" : "Fee Amazon"}
                        </div>
                        <div className="text-zinc-300 tabular-nums">
                          {globalMarketplace === "REDCARE_IT"
                            ? shopifyRow ? fmtEurNoWrap(shopifyRow.redcareFee) : "—"
                            : totalRow ? fmtEurNoWrap(totalRow.amazonFees) : "—"}
                        </div>
                      </>
                    )}
                  </div>
                  <div>
                    <div className="text-zinc-500 text-[10px]">Spedizioni Redcare</div>
                    <div className="text-zinc-300 tabular-nums">
                      {shopifyRow ? fmtEurNoWrap(shopifyRow.redcareShippingCost) : "—"}
                    </div>
                  </div>
                </div>
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(event) => {
                    event.stopPropagation();
                    setShowFeeDetails(false);
                    setBreakdown({
                      label: tileDateLabel(tile), sales: combinedSales,
                      profit: combinedNetProfit, amazonFees: totalRow?.amazonFees ?? 0,
                      redcareFee: shopifyRow?.redcareFee ?? 0, ads: combinedAdSpend,
                      redcareShippingCost: shopifyRow?.redcareShippingCost ?? 0,
                      cogs: (totalRow?.cogs ?? 0) + (shopifyRow?.redcareCogs ?? 0), vat: combinedVat,
                      refunds: combinedRefunds, units: combinedUnits,
                    });
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault(); event.stopPropagation();
                      setShowFeeDetails(false);
                      setBreakdown({
                        label: tileDateLabel(tile), sales: combinedSales,
                        profit: combinedNetProfit, amazonFees: totalRow?.amazonFees ?? 0,
                        redcareFee: shopifyRow?.redcareFee ?? 0, ads: combinedAdSpend,
                        redcareShippingCost: shopifyRow?.redcareShippingCost ?? 0,
                        cogs: (totalRow?.cogs ?? 0) + (shopifyRow?.redcareCogs ?? 0), vat: combinedVat,
                        refunds: combinedRefunds, units: combinedUnits,
                      });
                    }
                  }}
                  className="mt-1 inline-flex w-full items-center justify-center rounded-md border border-bg-border bg-bg-card/70 py-1.5 text-[9px] font-bold uppercase tracking-[0.14em] text-zinc-500 transition hover:border-accent-primary hover:text-accent-primary"
                >
                  Apri dettaglio <ChevronDown size={12} className="ml-1" />
                </span>
              </div>
            </button>
          );
        })}
      </div>
      {breakdown && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/45 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={`Dettaglio ${breakdown.label}`}>
          <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-bg-border bg-bg-card shadow-2xl">
            <div className="flex items-start justify-between border-b border-bg-border px-5 py-4 sm:px-6">
              <div><div className="text-[10px] font-bold uppercase tracking-[0.22em] text-zinc-500">Full breakdown</div><h2 className="mt-1 text-xl font-bold text-zinc-900 dark:text-zinc-100">{breakdown.label}</h2></div>
              <button type="button" aria-label="Chiudi dettaglio" onClick={() => setBreakdown(null)} className="rounded-full p-2 text-zinc-500 hover:bg-bg-hover hover:text-zinc-900 dark:hover:text-white"><X size={18} /></button>
            </div>
            <div className="max-h-[78vh] overflow-y-auto p-4 sm:p-6">
              <div className="rounded-xl border border-accent-primary/20 bg-accent-blue/10 px-4 py-4 sm:px-5"><div className="flex flex-wrap items-end justify-between gap-3"><div><div className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent-primary">Incasso (IVA incl.)</div><div className="mt-1 text-3xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{fmtEur(breakdown.sales)}</div></div><div className="text-right"><div className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-500">Margine pulito</div><div className={`mt-1 text-xl font-bold tabular-nums ${breakdown.profit < 0 ? "text-accent-red" : "text-accent-primary"}`}>{fmtEur(breakdown.profit)}</div></div></div><div className="mt-3 text-xs text-zinc-500">{breakdown.units.toLocaleString("it-IT", { useGrouping: "always" })} unità · dati separati per marketplace</div></div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <BreakdownItem label="Advertising" value={breakdown.ads} />
                <BreakdownItem label="Spedizioni Redcare" value={breakdown.redcareShippingCost} />
                <div className="rounded-xl border border-bg-border bg-bg-hover/25 p-4"><div className="flex items-center justify-between"><span className="text-xs font-semibold text-zinc-500">Marketplace fees</span><span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{fmtEur(-(breakdown.amazonFees + breakdown.redcareFee))}</span></div><button type="button" onClick={() => setShowFeeDetails((value) => !value)} className="mt-3 flex w-full items-center justify-between rounded-lg bg-bg-card px-3 py-2 text-left text-xs text-zinc-500 hover:text-accent-primary"><span>{showFeeDetails ? "Nascondi voci" : "+ 2 voci"}</span><ChevronDown size={14} className={showFeeDetails ? "rotate-180" : ""} /></button>{showFeeDetails && <div className="mt-2 space-y-2 border-t border-bg-border pt-2 text-xs"><BreakdownSubItem label="Fee Amazon" value={breakdown.amazonFees} /><BreakdownSubItem label="Fee Redcare (15%)" value={breakdown.redcareFee} /></div>}</div>
                <BreakdownItem label="Cost of goods" value={breakdown.cogs} /><BreakdownItem label="Refund cost" value={breakdown.refunds} /><BreakdownItem label="VAT / taxes" value={breakdown.vat} />
              </div>
              <div className="mt-4 rounded-lg border border-dashed border-bg-border px-4 py-3 text-xs text-zinc-500">Le fee sono attribuite al marketplace di origine: la fee Redcare del 15% e il costo di spedizione di €4,36 per ordine non vengono mai applicati alle vendite Amazon. Le voci non presenti nella sorgente dati restano escluse, non stimate.</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function BreakdownItem({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl border border-bg-border bg-bg-hover/25 p-4"><div className="text-xs font-semibold text-zinc-500">{label}</div><div className="mt-2 text-lg font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{fmtEur(-Math.abs(value))}</div></div>;
}

function BreakdownSubItem({ label, value }: { label: string; value: number }) {
  return <div className="flex items-center justify-between"><span className="text-zinc-500">{label}</span><span className="tabular-nums text-zinc-800 dark:text-zinc-200">{fmtEur(-Math.abs(value))}</span></div>;
}
