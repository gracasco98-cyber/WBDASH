"use client";
import { useState, useEffect, Fragment } from "react";
import type {
  ProductPerformanceGroup,
  ProductPerformanceRow,
  ProductPerformance,
  AmazonOrder,
} from "@/lib/api";
import { api } from "@/lib/api";
import { getMeta } from "@/lib/marketplaces";
import MetricRow, {
  fmtEur,
  IDENTITY_COLUMN_CLASS,
  METRIC_COLUMN_CLASSES,
  SUMMARY_IDENTITY_COLUMN_CLASS,
  SUMMARY_METRIC_COLUMN_CLASSES,
} from "./MetricRow";
import { renderMarkdown } from "@/components/ChatWidget";
import {
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Pencil,
  Search,
  Download,
  Table2,
  PackageSearch,
  Columns3,
  ShoppingCart,
  Package,
  Sparkles,
  Loader2,
  RotateCcw,
  TrendingUp,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
} from "lucide-react";

export type GroupBy = "marketplace" | "product" | "brand" | "paese";
export type ViewMode = "product" | "orders";
type TableLayout = "summary" | "complete";
export type AdvertisingSortColumn = "ACOS" | "TACOS";
export type AdvertisingSortDirection = "asc" | "desc";

export interface AdvertisingSort {
  column: AdvertisingSortColumn;
  direction: AdvertisingSortDirection;
}

interface Props {
  groups: ProductPerformanceGroup[];
  groupBy: GroupBy;
  onGroupByChange: (g: GroupBy) => void;
  onRenamed: () => void;
  onMoved: () => void;
  onVatRateChanged?: () => void;
  /** Non-Amazon channels (Shopify: Redcare, Temu, eBay, ...), pre-built via
   *  buildShopifyMarketplaceRows. Only shown in the "marketplace" grouping —
   *  Shopify products have no unified identity with Amazon ASINs to group by
   *  in "product" mode, so that mode stays Amazon-only. */
  shopifyMarketplaceRows?: RowEntry[];
  /** Current period + marketplace filter, reused for the "Ordini" view's own
   *  Amazon orders fetch — omitted, that toggle option doesn't fetch/render
   *  (existing callers/tests are unaffected). */
  dateRange?: { from: string; to: string };
  marketplace?: string;
  amazonAccountId?: string;
}

const MARKETPLACE_LABEL: Record<string, string> = {
  IT: "Amazon.it",
  DE: "Amazon.de",
  FR: "Amazon.fr",
  ES: "Amazon.es",
  UK: "Amazon.co.uk",
  PL: "Amazon.pl",
  NL: "Amazon.nl",
  SE: "Amazon.se",
  BE: "Amazon.com.be",
};

const MARKETPLACE_IDENTITY: Record<string, { flag: string; country: string }> = {
  IT: { flag: "🇮🇹", country: "Italia" },
  DE: { flag: "🇩🇪", country: "Germania" },
  FR: { flag: "🇫🇷", country: "Francia" },
  ES: { flag: "🇪🇸", country: "Spagna" },
  UK: { flag: "🇬🇧", country: "Regno Unito" },
  PL: { flag: "🇵🇱", country: "Polonia" },
  NL: { flag: "🇳🇱", country: "Paesi Bassi" },
  SE: { flag: "🇸🇪", country: "Svezia" },
  BE: { flag: "🇧🇪", country: "Belgio" },
};

const COLUMNS = [
  "Marketplace / Prodotto",
  "Unità",
  "Resi",
  "Incasso",
  "Promo",
  "% Resi",
  "Ads",
  "Vendite Ads",
  "ACOS",
  "TACOS",
  "Fee marketplace",
  "COGS",
  "IVA",
  "Profitto lordo",
  "Margine pulito",
  "Payout",
  "Margine",
  "ROI",
  "Prezzo medio",
  "BSR",
  "Stock",
];

/** Mirrors the thead's group-header colSpan grouping — used to shrink (or
 *  hide entirely) a group header when the "Colonne" picker hides one or
 *  more of its member columns. */
const COLUMN_GROUPS: { label: string; className: string; columns: string[] }[] =
  [
    { label: "Volume", className: "", columns: ["Unità", "Resi", "Incasso"] },
    {
      label: "Vendite",
      className: "text-accent-blue/80",
      columns: ["Promo", "% Resi"],
    },
    {
      label: "Advertising",
      className: "text-accent-purple/80",
      columns: ["Ads", "Vendite Ads", "ACOS", "TACOS"],
    },
    {
      label: "Costi",
      className: "text-accent-red/80",
      columns: ["Fee marketplace", "COGS", "IVA"],
    },
    {
      label: "Risultato",
      className: "text-accent-primary/90",
      columns: [
        "Profitto lordo",
        "Margine pulito",
        "Payout",
        "Margine",
      ],
    },
    {
      label: "Efficienza",
      className: "text-accent-purple/80",
      columns: ["ROI", "Prezzo medio"],
    },
    {
      label: "Inventario",
      className: "text-accent-amber/90",
      columns: ["BSR", "Stock"],
    },
  ];

const INSIGHT_QUESTION =
  "Analizza le performance dei prodotti in questo periodo: quali sono i migliori e i peggiori per fatturato e margine, ci sono resi anomali o prodotti senza dati di costo/margine? Dammi 2-3 suggerimenti concreti e azionabili.";

const HIDDEN_COLUMNS_STORAGE_KEY = "products_table_hidden_columns_v1";

const SUMMARY_COLUMNS = new Set([
  "Unità",
  "Incasso",
  "Ads",
  "Vendite Ads",
  "ACOS",
  "TACOS",
  "Margine pulito",
  "Margine",
  "Stock",
]);

function adEfficiency(
  adsSpend: number | null,
  adSales: number | null,
  totalSales: number,
) {
  const tacos = adsSpend !== null && totalSales > 0 ? adsSpend / totalSales : null;
  return {
    adSales,
    acos: adsSpend !== null && adSales !== null && adSales > 0
      ? adsSpend / adSales
      : null,
    tacos,
    // Kept for older dashboard consumers until they migrate to the explicit
    // ACOS/TACOS fields. Historically this value was TACOS.
    realAcos: tacos,
  };
}

function loadHiddenColumns(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(HIDDEN_COLUMNS_STORAGE_KEY);
    // Drop names of renamed/removed columns: a stale entry would otherwise
    // inflate hiddenColumns.size and shrink the "no rows" colSpan.
    return raw
      ? new Set((JSON.parse(raw) as string[]).filter((c) => COLUMNS.includes(c)))
      : new Set();
  } catch {
    return new Set();
  }
}

export interface RowEntry {
  key: string;
  label: string;
  metrics: ProductPerformanceRow;
  children?: { key: string; label: string; metrics: ProductPerformanceRow }[];
}

function advertisingMetric(
  row: ProductPerformanceRow,
  column: AdvertisingSortColumn,
): number | null {
  const value = column === "ACOS" ? row.acos : (row.tacos ?? row.realAcos);
  return value != null && Number.isFinite(value) ? value : null;
}

/** Sorts groups and their product children by advertising efficiency.
 * Missing metrics always stay at the bottom, in both directions. */
export function sortRowsByAdvertisingMetric(
  rows: RowEntry[],
  sort: AdvertisingSort,
): RowEntry[] {
  const compare = (
    left: { label: string; metrics: ProductPerformanceRow },
    right: { label: string; metrics: ProductPerformanceRow },
  ) => {
    const leftValue = advertisingMetric(left.metrics, sort.column);
    const rightValue = advertisingMetric(right.metrics, sort.column);
    if (leftValue === null) return rightValue === null ? left.label.localeCompare(right.label, "it") : 1;
    if (rightValue === null) return -1;
    const difference = leftValue - rightValue;
    if (difference === 0) return left.label.localeCompare(right.label, "it");
    return sort.direction === "asc" ? difference : -difference;
  };

  return rows
    .map((entry) => ({
      ...entry,
      children: entry.children ? [...entry.children].sort(compare) : undefined,
    }))
    .sort(compare);
}

const EMPTY_COST_ROW: Omit<
  ProductPerformanceRow,
  | "marketplace"
  | "sku"
  | "units"
  | "sales"
  | "refundsAmount"
  | "avgSellingPrice"
  | "refundPct"
> = {
  identifierId: "",
  asin: "",
  bsr: null,
  hasRealFees: false,
  hasRealCogs: false,
  hasStockData: false,
  costDataAvailable: false,
  promo: 0,
  refundsCount: 0,
  adsSpend: null,
  adSales: null,
  acos: null,
  tacos: null,
  realAcos: null,
  amazonFees: 0,
  cogs: 0,
  stock: 0,
  grossProfit: 0,
  netProfit: 0,
  estimatedPayout: 0,
  margin: 0,
  roi: 0,
};

/** Known 2-letter Amazon marketplace/country codes — used to recognize a
 *  country suffix on non-Amazon channel codes (e.g. "REDCARE_IT" -> "IT")
 *  when grouping by Paese. A channel with no recognizable country (EBAY,
 *  TIKTOK, SHOPIFY_DIRECT, ...) keeps its own bucket rather than being
 *  fabricated into a guessed country. */
const KNOWN_COUNTRY_CODES = new Set([
  "IT",
  "DE",
  "FR",
  "ES",
  "UK",
  "PL",
  "US",
  "CA",
  "NL",
  "SE",
  "BE",
]);

function countryOf(marketplaceCode: string): string {
  if (KNOWN_COUNTRY_CODES.has(marketplaceCode)) return marketplaceCode;
  const suffix = marketplaceCode.slice(marketplaceCode.lastIndexOf("_") + 1);
  return KNOWN_COUNTRY_CODES.has(suffix) ? suffix : marketplaceCode;
}

const COUNTRY_LABEL: Record<string, string> = {
  IT: "IT",
  DE: "DE",
  FR: "FR",
  ES: "ES",
  UK: "UK",
  PL: "PL",
  US: "US",
  CA: "CA",
  NL: "NL",
  SE: "SE",
  BE: "BE",
};

/**
 * Builds marketplace-grouped rows for non-Amazon channels from the plain
 * per-product Shopify performance list (/api/products), in the same RowEntry
 * shape ProductsPerformanceTable already renders — so Redcare/Temu/eBay/...
 * show up alongside Amazon.xx in the "marketplace" grouping. Redcare reuses
 * the configured Amazon COGS through the shared ProductIdentifier SKU/ASIN;
 * channels without a cost model keep their cost/profit columns blank.
 */
export function buildShopifyMarketplaceRows(
  products: ProductPerformance[],
  adSpendByMarketplace: Record<string, number> = {},
): RowEntry[] {
  const redcareMetrics = (base: { sales: number; refundsAmount: number; adsSpend: number | null; vatAmount?: number; cogs: number; hasCogs: boolean }) => {
    const vatAmount = base.vatAmount ?? 0;
    const fees = Math.max(0, base.sales - base.refundsAmount) * 0.15;
    const ads = base.adsSpend ?? 0;
    const grossProfit = base.sales - base.refundsAmount - vatAmount - fees - base.cogs;
    const netProfit = grossProfit - ads;
    return {
      vatAmount,
      amazonFees: fees,
      cogs: base.cogs,
      grossProfit,
      netProfit,
      // Payout is the cash Redcare pays out; the VAT inside it is owed later
      // and is removed from the net margin instead.
      estimatedPayout: base.sales - base.refundsAmount - fees - ads,
      margin: base.sales > 0 ? netProfit / base.sales : 0,
      roi: base.cogs > 0 ? netProfit / base.cogs : 0,
      ...adEfficiency(base.adsSpend, null, base.sales),
      costDataAvailable: true,
      hasRealFees: false,
      hasRealCogs: base.hasCogs,
      feeKind: "redcare" as const,
    };
  };
  const byMarketplace = new Map<string, ProductPerformance[]>();
  for (const p of products) {
    const list = byMarketplace.get(p.marketplace) ?? [];
    list.push(p);
    byMarketplace.set(p.marketplace, list);
  }
  // Keep advertising-only channels visible even when there are no orders in
  // the selected period (a common case for a newly started Redcare campaign).
  for (const [mp, spend] of Object.entries(adSpendByMarketplace)) {
    if (spend > 0 && !byMarketplace.has(mp)) {
      byMarketplace.set(mp, [{
        shopifyProductId: `ads-${mp}`,
        productTitle: `Ads ${getMeta(mp).label}`,
        sku: null,
        imageUrl: null,
        marketplace: mp,
        unitsSold: 0,
        grossRevenue: 0,
        refundedAmount: 0,
        netRevenue: -spend,
        orderCount: 0,
        avgUnitPrice: 0,
        totalDiscount: 0,
        adSpend: spend,
      }]);
    }
  }
  return [...byMarketplace.entries()].map(([mp, items]) => {
    const units = items.reduce((s, p) => s + p.unitsSold, 0);
    const sales = items.reduce((s, p) => s + p.grossRevenue, 0);
    const refundsAmount = items.reduce((s, p) => s + p.refundedAmount, 0);
    const isRedcare = mp === "REDCARE_IT";
    const soldItems = items.filter((item) => item.unitsSold > 0);
    const cogs = items.reduce((sum, item) => sum + (item.cogsTotal ?? 0), 0);
    const hasCogs = soldItems.length > 0 && soldItems.every((item) => item.hasCogs === true);
    return {
      key: `shopify-${mp}`,
      label: getMeta(mp).label,
      metrics: {
        ...EMPTY_COST_ROW,
        marketplace: mp,
        sku: null,
        units,
        sales,
        refundsAmount,
        refundPct: sales > 0 ? refundsAmount / sales : 0,
        avgSellingPrice: units > 0 ? sales / units : 0,
        adsSpend: Object.prototype.hasOwnProperty.call(adSpendByMarketplace, mp)
          ? adSpendByMarketplace[mp]
          : null,
        ...(isRedcare ? redcareMetrics({ sales, refundsAmount, adsSpend: adSpendByMarketplace[mp] ?? null, vatAmount: items.reduce((sum, item) => sum + (item.vatAmount ?? 0), 0), cogs, hasCogs }) : {}),
      },
      children: items.map((p) => {
        const productAds = sales > 0
          ? (adSpendByMarketplace[mp] ?? 0) * p.grossRevenue / sales
          : (p.adSpend ?? 0);
        return {
        key: `shopify-${mp}-${p.shopifyProductId}`,
        label: p.productTitle,
        metrics: {
          ...EMPTY_COST_ROW,
          marketplace: mp,
          sku: p.sku,
          units: p.unitsSold,
          sales: p.grossRevenue,
          refundsAmount: p.refundedAmount,
          refundPct: p.grossRevenue > 0 ? p.refundedAmount / p.grossRevenue : 0,
          avgSellingPrice: p.avgUnitPrice,
          adsSpend: isRedcare ? productAds : (p.adSpend ?? null),
          ...(isRedcare ? redcareMetrics({ sales: p.grossRevenue, refundsAmount: p.refundedAmount, adsSpend: productAds, vatAmount: p.vatAmount ?? 0, cogs: p.cogsTotal ?? 0, hasCogs: p.hasCogs === true }) : {}),
          imageUrl: p.imageUrl,
        },
      }; }),
    };
  });
}

function buildRowsByProduct(groups: ProductPerformanceGroup[]): RowEntry[] {
  return groups.map((g) => ({
    key: g.product.id,
    label: g.product.name,
    metrics: g.aggregate,
    children: g.rows.map((r) => ({
      key: `${g.product.id}-${r.marketplace}-${r.asin}`,
      label: MARKETPLACE_LABEL[r.marketplace] ?? r.marketplace,
      metrics: r,
    })),
  }));
}

function buildRowsByMarketplace(groups: ProductPerformanceGroup[]): RowEntry[] {
  const byMarketplace = new Map<
    string,
    { rows: ProductPerformanceRow[]; labels: Map<string, string> }
  >();
  for (const g of groups) {
    for (const r of g.rows) {
      const entry = byMarketplace.get(r.marketplace) ?? {
        rows: [] as ProductPerformanceRow[],
        labels: new Map<string, string>(),
      };
      entry.rows.push(r);
      entry.labels.set(`${g.product.id}::${r.asin}`, g.product.name);
      byMarketplace.set(r.marketplace, entry);
    }
  }
  return [...byMarketplace.entries()].map(([mp, { rows, labels }]) => {
    const sum = rows.reduce(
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
        vatAmount: (acc.vatAmount ?? 0) + (r.vatAmount ?? 0),
        adsSpend:
          r.adsSpend !== null ? (acc.adsSpend ?? 0) + r.adsSpend : acc.adsSpend,
        adSales:
          r.adSales != null ? (acc.adSales ?? 0) + r.adSales : acc.adSales,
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
        adsSpend: null as number | null,
        adSales: null as number | null,
      },
    );
    const aggregate: ProductPerformanceRow = {
      identifierId: "",
      asin: "",
      marketplace: mp,
      sku: null,
      bsr: null,
      hasRealFees: rows.every((r) => r.hasRealFees),
      hasRealCogs: rows.every((r) => r.hasRealCogs),
      hasStockData: rows.every((r) => r.hasStockData),
      refundPct: sum.sales > 0 ? sum.refundsAmount / sum.sales : 0,
      ...adEfficiency(sum.adsSpend, sum.adSales, sum.sales),
      margin: sum.sales > 0 ? sum.netProfit / sum.sales : 0,
      roi: sum.cogs > 0 ? sum.netProfit / sum.cogs : 0,
      avgSellingPrice: sum.units > 0 ? sum.sales / sum.units : 0,
      ...sum,
    };
    return {
      key: mp,
      label: MARKETPLACE_LABEL[mp] ?? mp,
      metrics: aggregate,
      children: rows.map((r) => {
        const productName =
          [...labels.entries()].find(([k]) => k.endsWith(`::${r.asin}`))?.[1] ??
          r.asin;
        return { key: `${mp}-${r.asin}`, label: productName, metrics: r };
      }),
    };
  });
}

function buildRowsByBrand(groups: ProductPerformanceGroup[]): RowEntry[] {
  const byBrand = new Map<string, ProductPerformanceGroup[]>();
  for (const g of groups) {
    const brand = g.product.brand ?? "Senza marca";
    const list = byBrand.get(brand) ?? [];
    list.push(g);
    byBrand.set(brand, list);
  }
  return [...byBrand.entries()].map(([brand, brandGroups]) => {
    const sum = brandGroups.reduce(
      (acc, g) => ({
        units: acc.units + g.aggregate.units,
        sales: acc.sales + g.aggregate.sales,
        promo: acc.promo + g.aggregate.promo,
        refundsAmount: acc.refundsAmount + g.aggregate.refundsAmount,
        refundsCount: acc.refundsCount + g.aggregate.refundsCount,
        amazonFees: acc.amazonFees + g.aggregate.amazonFees,
        cogs: acc.cogs + g.aggregate.cogs,
        stock: acc.stock + g.aggregate.stock,
        grossProfit: acc.grossProfit + g.aggregate.grossProfit,
        netProfit: acc.netProfit + g.aggregate.netProfit,
        estimatedPayout: acc.estimatedPayout + g.aggregate.estimatedPayout,
        adsSpend:
          g.aggregate.adsSpend !== null
            ? (acc.adsSpend ?? 0) + g.aggregate.adsSpend
            : acc.adsSpend,
        adSales:
          g.aggregate.adSales != null
            ? (acc.adSales ?? 0) + g.aggregate.adSales
            : acc.adSales,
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
        adsSpend: null as number | null,
        adSales: null as number | null,
      },
    );
    const aggregate: ProductPerformanceRow = {
      identifierId: "",
      asin: "",
      marketplace: "ALL",
      sku: null,
      bsr: null,
      hasRealFees: brandGroups.every((g) => g.aggregate.hasRealFees),
      hasRealCogs: brandGroups.every((g) => g.aggregate.hasRealCogs),
      hasStockData: brandGroups.every((g) => g.aggregate.hasStockData),
      refundPct: sum.sales > 0 ? sum.refundsAmount / sum.sales : 0,
      ...adEfficiency(sum.adsSpend, sum.adSales, sum.sales),
      margin: sum.sales > 0 ? sum.netProfit / sum.sales : 0,
      roi: sum.cogs > 0 ? sum.netProfit / sum.cogs : 0,
      avgSellingPrice: sum.units > 0 ? sum.sales / sum.units : 0,
      ...sum,
    };
    return {
      key: `brand-${brand}`,
      label: brand,
      metrics: aggregate,
      children: brandGroups.map((g) => ({
        key: `brand-${brand}-${g.product.id}`,
        label: g.product.name,
        metrics: g.aggregate,
      })),
    };
  });
}

/** Merges already marketplace/channel-grouped rows (Amazon marketplaces +
 *  Shopify/Redcare channels) into one row per country, using the country
 *  code embedded in each channel's own marketplace string. A channel with
 *  no recognizable country (EBAY, TIKTOK, ...) keeps its own bucket. */
function buildRowsByCountry(
  amazonMarketplaceRows: RowEntry[],
  shopifyRows: RowEntry[],
): RowEntry[] {
  const byCountry = new Map<string, RowEntry[]>();
  for (const entry of [...amazonMarketplaceRows, ...shopifyRows]) {
    const country = countryOf(entry.metrics.marketplace);
    const list = byCountry.get(country) ?? [];
    list.push(entry);
    byCountry.set(country, list);
  }
  return [...byCountry.entries()].map(([country, entries]) => {
    const sum = entries.reduce(
      (acc, e) => ({
        units: acc.units + e.metrics.units,
        sales: acc.sales + e.metrics.sales,
        promo: acc.promo + e.metrics.promo,
        refundsAmount: acc.refundsAmount + e.metrics.refundsAmount,
        refundsCount: acc.refundsCount + e.metrics.refundsCount,
        amazonFees: acc.amazonFees + e.metrics.amazonFees,
        cogs: acc.cogs + e.metrics.cogs,
        stock: acc.stock + e.metrics.stock,
        grossProfit: acc.grossProfit + e.metrics.grossProfit,
        netProfit: acc.netProfit + e.metrics.netProfit,
        estimatedPayout: acc.estimatedPayout + e.metrics.estimatedPayout,
        adsSpend:
          e.metrics.adsSpend !== null
            ? (acc.adsSpend ?? 0) + e.metrics.adsSpend
            : acc.adsSpend,
        adSales:
          e.metrics.adSales != null
            ? (acc.adSales ?? 0) + e.metrics.adSales
            : acc.adSales,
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
        adsSpend: null as number | null,
        adSales: null as number | null,
      },
    );
    const aggregate: ProductPerformanceRow = {
      identifierId: "",
      asin: "",
      marketplace: country,
      feeKind: (() => {
        const kinds = new Set(
          entries.map((e) =>
            e.metrics.feeKind ??
              (e.metrics.marketplace.startsWith("REDCARE") ? "redcare" : "amazon"),
          ),
        );
        return kinds.size === 1
          ? ([...kinds][0] as "amazon" | "redcare")
          : "mixed";
      })(),
      sku: null,
      bsr: null,
      hasRealFees: entries.every((e) => e.metrics.hasRealFees),
      hasRealCogs: entries.every((e) => e.metrics.hasRealCogs),
      hasStockData: entries.every((e) => e.metrics.hasStockData),
      refundPct: sum.sales > 0 ? sum.refundsAmount / sum.sales : 0,
      ...adEfficiency(sum.adsSpend, sum.adSales, sum.sales),
      margin: sum.sales > 0 ? sum.netProfit / sum.sales : 0,
      roi: sum.cogs > 0 ? sum.netProfit / sum.cogs : 0,
      avgSellingPrice: sum.units > 0 ? sum.sales / sum.units : 0,
      ...sum,
    };
    return {
      key: `country-${country}`,
      label: KNOWN_COUNTRY_CODES.has(country)
        ? country
        : getMeta(country).label,
      metrics: aggregate,
      children: entries.map((e) => ({
        key: `country-${country}-${e.key}`,
        label: e.label,
        metrics: e.metrics,
      })),
    };
  });
}

/** The table's rows for one grouping: Amazon from the product groups, the
 *  other channels from their pre-built rows. Also used by the home table. */
export function buildPerformanceRows(
  groupBy: GroupBy,
  groups: ProductPerformanceGroup[],
  shopifyRows: RowEntry[],
): RowEntry[] {
  if (groupBy === "product") return [...buildRowsByProduct(groups), ...shopifyRows];
  if (groupBy === "brand") return buildRowsByBrand(groups);
  if (groupBy === "paese") return buildRowsByCountry(buildRowsByMarketplace(groups), shopifyRows);
  return [...buildRowsByMarketplace(groups), ...shopifyRows];
}

function csvField(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

/** CSV export of the top-level (parent) rows currently visible in the
 *  table — matches the desktop table's own column set (COLUMNS). */
export function buildProductsCsv(rows: RowEntry[]): string {
  const lines = rows.map((entry) => {
    const m = entry.metrics;
    return [
      entry.label,
      String(m.units),
      String(m.refundsCount),
      m.sales.toFixed(2),
      m.promo.toFixed(2),
      (m.refundPct * 100).toFixed(1),
      m.adsSpend !== null ? m.adsSpend.toFixed(2) : "",
      m.adSales != null ? m.adSales.toFixed(2) : "",
      m.acos != null ? (m.acos * 100).toFixed(1) : "",
      (m.tacos ?? m.realAcos) !== null
        ? ((m.tacos ?? m.realAcos)! * 100).toFixed(1)
        : "",
      m.feeKind === "mixed" ? "" : m.amazonFees.toFixed(2),
      m.cogs.toFixed(2),
      (m.vatAmount ?? 0).toFixed(2),
      m.grossProfit.toFixed(2),
      m.netProfit.toFixed(2),
      m.estimatedPayout.toFixed(2),
      (m.margin * 100).toFixed(1),
      m.roi.toFixed(2),
      m.avgSellingPrice.toFixed(2),
      m.bsr !== null ? String(m.bsr) : "",
      String(m.stock),
    ]
      .map(csvField)
      .join(";");
  });
  return [COLUMNS.map(csvField).join(";"), ...lines].join("\n");
}

/** Inline-editable "IVA %" field for one identifier row — same crude-but-
 *  functional pattern as the existing "Sposta prodotto" affordance (no
 *  dedicated edit modal exists in this table yet). Commits on blur or Enter;
 *  an empty value clears the rate (sends null). */
function VatRateEditor({
  identifierId,
  initialRate,
  onSave,
}: {
  identifierId: string;
  initialRate: number | null | undefined;
  onSave: (identifierId: string, vatRate: number | null) => void;
}) {
  const [value, setValue] = useState(
    initialRate != null ? String(initialRate) : "",
  );

  const commit = () => {
    const trimmed = value.trim();
    const parsed = trimmed === "" ? null : Number(trimmed);
    if (parsed !== null && Number.isNaN(parsed)) return;
    onSave(identifierId, parsed);
  };

  return (
    <span className="ml-2 inline-flex items-center gap-1">
      <span className="text-[10px] text-zinc-500">IVA</span>
      <input
        aria-label="Aliquota IVA %"
        type="number"
        step="0.01"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        onBlur={commit}
        placeholder="—"
        className="w-12 text-[10px] bg-bg-base border border-bg-border rounded px-1 py-0.5 text-zinc-300"
      />
      <span className="text-[10px] text-zinc-600">%</span>
    </span>
  );
}

export default function ProductsPerformanceTable({
  groups,
  groupBy,
  onGroupByChange,
  onRenamed,
  onMoved,
  onVatRateChanged,
  shopifyMarketplaceRows,
  dateRange,
  marketplace,
  amazonAccountId,
}: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [movingId, setMovingId] = useState<string | null>(null);
  const [targetProductId, setTargetProductId] = useState("");
  const [images, setImages] = useState<Record<string, string | null>>({});
  const [search, setSearch] = useState("");
  const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(() =>
    loadHiddenColumns(),
  );
  const [columnsPickerOpen, setColumnsPickerOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("product");
  const [tableLayout, setTableLayout] = useState<TableLayout>("summary");
  const [advertisingSort, setAdvertisingSort] = useState<AdvertisingSort>({
    column: "ACOS",
    direction: "asc",
  });
  const [orders, setOrders] = useState<AmazonOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [insightOpen, setInsightOpen] = useState(false);
  const [insightLoading, setInsightLoading] = useState(false);
  const [insightReply, setInsightReply] = useState<string | null>(null);
  const [insightError, setInsightError] = useState<string | null>(null);

  const toggleColumn = (column: string) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      next.has(column) ? next.delete(column) : next.add(column);
      try {
        window.localStorage.setItem(
          HIDDEN_COLUMNS_STORAGE_KEY,
          JSON.stringify([...next]),
        );
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const rows = buildPerformanceRows(groupBy, groups, shopifyMarketplaceRows ?? []);

  const effectiveHiddenColumns =
    tableLayout === "summary"
      ? new Set([
          ...hiddenColumns,
          ...COLUMNS.slice(1).filter((column) => !SUMMARY_COLUMNS.has(column)),
        ])
      : hiddenColumns;
  const identityColumnClass =
    tableLayout === "summary"
      ? SUMMARY_IDENTITY_COLUMN_CLASS
      : IDENTITY_COLUMN_CLASS;
  const metricColumnClasses =
    tableLayout === "summary"
      ? SUMMARY_METRIC_COLUMN_CLASSES
      : METRIC_COLUMN_CLASSES;

  const searchedRows = (() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (entry) =>
        entry.label.toLowerCase().includes(q) ||
        entry.children?.some((c) => c.label.toLowerCase().includes(q)),
    );
  })();
  const filteredRows = sortRowsByAdvertisingMetric(searchedRows, advertisingSort);

  const toggleAdvertisingSort = (column: AdvertisingSortColumn) => {
    setAdvertisingSort((current) => ({
      column,
      direction:
        current.column === column && current.direction === "asc" ? "desc" : "asc",
    }));
  };

  const buildInsightContext = () => {
    const period = dateRange ? `${dateRange.from} → ${dateRange.to}` : "periodo corrente della dashboard";
    const mp = marketplace && marketplace !== "all" ? marketplace : "tutti i marketplace";
    const groupLabel = { marketplace: "Marketplace", product: "Prodotto", brand: "Brand", paese: "Paese" }[groupBy];
    return `Tabella Prodotti — periodo ${period}, marketplace: ${mp}, raggruppamento: ${groupLabel}, ${filteredRows.length} righe visibili.`;
  };

  const fetchInsight = async () => {
    setInsightLoading(true);
    setInsightError(null);
    try {
      const { reply } = await api.chat.send(
        [{ role: "user", content: INSIGHT_QUESTION }],
        buildInsightContext(),
      );
      setInsightReply(reply);
    } catch (err) {
      console.error("[ProductsPerformanceTable] Insight AI failed:", err);
      setInsightError(err instanceof Error ? err.message : "Errore sconosciuto");
    } finally {
      setInsightLoading(false);
    }
  };

  const handleInsightToggle = () => {
    const opening = !insightOpen;
    setInsightOpen(opening);
    if (opening && insightReply === null && !insightLoading) fetchInsight();
  };

  const handleExport = () => {
    const csv = buildProductsCsv(filteredRows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "prodotti.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    const asins = [
      ...new Set(
        groups.flatMap((g) => g.rows.map((r) => r.asin)).filter(Boolean),
      ),
    ];
    if (asins.length === 0) return;
    let cancelled = false;
    api.amazon
      .catalogImages(asins)
      .then((map) => {
        if (!cancelled) setImages(map);
      })
      .catch((err) =>
        console.error(
          "[ProductsPerformanceTable] Failed to load thumbnails:",
          err,
        ),
      );
    return () => {
      cancelled = true;
    };
  }, [groups]);

  const dateRangeFrom = dateRange?.from;
  const dateRangeTo = dateRange?.to;

  useEffect(() => {
    if (viewMode !== "orders" || !dateRangeFrom || !dateRangeTo) return;
    let cancelled = false;
    setOrdersLoading(true);
    const params: Record<string, string> = { from: dateRangeFrom, to: dateRangeTo };
    if (marketplace && marketplace !== "all") params.marketplace = marketplace;
    if (amazonAccountId) params.amazonAccountId = amazonAccountId;
    api.amazon
      .orders(params)
      .then((res) => {
        if (!cancelled) setOrders(res.orders);
      })
      .catch((err) =>
        console.error("[ProductsPerformanceTable] Failed to load orders:", err),
      )
      .finally(() => {
        if (!cancelled) setOrdersLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // dateRangeFrom/dateRangeTo (not the dateRange object) so a caller that
    // passes a fresh {from,to} literal every render — like page.tsx's JSX —
    // doesn't reopen this effect on every unrelated re-render.
  }, [viewMode, dateRangeFrom, dateRangeTo, marketplace, amazonAccountId]);

  const toggle = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });

  const handleRename = async (productId: string, currentName: string) => {
    const name = window.prompt("Nuovo nome prodotto:", currentName);
    if (!name || name === currentName) return;
    try {
      await api.productPerformance.rename(productId, name);
      onRenamed();
    } catch (err) {
      console.error("[ProductsPerformanceTable] Rename failed:", err);
      window.alert("Impossibile rinominare il prodotto. Riprova.");
    }
  };

  const handleVatRateSave = async (
    identifierId: string,
    vatRate: number | null,
  ) => {
    try {
      await api.productPerformance.updateVatRate(identifierId, vatRate);
      onVatRateChanged?.();
    } catch (err) {
      console.error("[ProductsPerformanceTable] VAT rate update failed:", err);
      window.alert("Impossibile aggiornare l'aliquota IVA. Riprova.");
    }
  };

  const handleMove = async (identifierId: string) => {
    if (!targetProductId) return;
    try {
      await api.productPerformance.moveIdentifier(
        identifierId,
        targetProductId,
      );
      setMovingId(null);
      setTargetProductId("");
      onMoved();
    } catch (err) {
      console.error("[ProductsPerformanceTable] Move failed:", err);
      window.alert("Impossibile spostare il prodotto. Riprova.");
    }
  };

  const parentLabel = (entry: RowEntry, isOpen: boolean) => {
    // Only the "product" grouping maps one top-level row to exactly one
    // product with a stable representative ASIN — Marketplace/Paese/Brand
    // rows are cross-product aggregates, so no single thumbnail applies.
    const representativeAsin =
      groupBy === "product" ? entry.children?.[0]?.metrics.asin : undefined;
    const thumb = representativeAsin
      ? (images[representativeAsin] ??
        entry.children?.[0]?.metrics.imageUrl ??
        null)
      : null;
    const marketplaceIdentity =
      groupBy === "marketplace"
        ? MARKETPLACE_IDENTITY[entry.metrics.marketplace]
        : undefined;
    const productCount = entry.children?.length ?? 0;
    return (
      <span className="inline-flex w-full min-w-0 items-center">
        {groupBy === "product" &&
          (thumb ? (
            <img
              src={thumb}
              alt=""
              className="mr-2 h-10 w-10 shrink-0 rounded-lg object-cover md:mr-3 md:h-11 md:w-11 md:rounded-md"
            />
          ) : (
            <div className="mr-2 h-10 w-10 shrink-0 rounded-lg bg-bg-hover md:mr-3 md:h-11 md:w-11 md:rounded-md" />
          ))}
        {marketplaceIdentity && (
          <span aria-hidden="true" className="mr-3 text-xl leading-none md:text-2xl">
            {marketplaceIdentity.flag}
          </span>
        )}
        <button
          aria-label={`Espandi ${entry.label}`}
          aria-expanded={isOpen}
          onClick={() => toggle(entry.key)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-none bg-transparent text-left text-inherit transition-colors hover:text-accent-primary"
        >
          {isOpen ? (
            <ChevronDown size={16} className="shrink-0 text-accent-primary" />
          ) : (
            <ChevronRight size={16} className="shrink-0 text-zinc-400" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold md:text-[13px] md:font-semibold">
              {entry.label}
            </span>
            {groupBy === "marketplace" ? (
              <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-normal text-zinc-500">
                {marketplaceIdentity?.country && <span>{marketplaceIdentity.country}</span>}
                <span>·</span>
                <span>{productCount} {productCount === 1 ? "prodotto" : "prodotti"}</span>
              </span>
            ) : (
              <span className="mt-0.5 block text-[10px] font-normal text-zinc-500 md:hidden">
                {isOpen ? "Nascondi metriche" : "Mostra tutte le metriche"}
              </span>
            )}
          </span>
        </button>
        {groupBy === "product" && (
          <button
            title="Rinomina"
            onClick={() => handleRename(entry.key, entry.label)}
            className="ml-1.5 bg-transparent border-none cursor-pointer text-zinc-500 hover:text-accent-blue transition-colors"
          >
            <Pencil size={11} />
          </button>
        )}
      </span>
    );
  };

  const childLabel = (child: {
    key: string;
    label: string;
    metrics: ProductPerformanceRow;
  }) => {
    // Righe Amazon: cercate per ASIN nella mappa caricata da catalogImages().
    // Righe Shopify/Redcare (asin sempre "", niente lookup ASIN possibile):
    // il backend restituisce già l'imageUrl del prodotto su metrics.imageUrl.
    const thumb = images[child.metrics.asin] ?? child.metrics.imageUrl ?? null;
    const hasIdentifiers = Boolean(child.metrics.asin || child.metrics.sku);
    const hasUnitCogs =
      child.metrics.costDataAvailable !== false && child.metrics.units > 0;
    const unitCogs = hasUnitCogs
      ? child.metrics.cogs / child.metrics.units
      : null;
    const stockClass =
      child.metrics.hasStockData && child.metrics.stock <= 20
        ? "text-accent-red"
        : "text-accent-amber";
    return (
      <>
        <div className="flex min-w-0 items-center gap-3 md:ml-7">
          {thumb ? (
            <img
              src={thumb}
              alt=""
              className="h-12 w-12 shrink-0 rounded-md border border-bg-border object-contain bg-white"
            />
          ) : (
            <div className="h-12 w-12 shrink-0 rounded-md border border-bg-border bg-bg-hover" />
          )}
          <CornerDownRight size={13} className="hidden shrink-0 text-zinc-400 md:block" />
          <span className="min-w-0 flex-1">
            {hasIdentifiers && (
              <span className="block truncate font-mono text-[10px] leading-tight text-zinc-500">
                {child.metrics.asin && <>ASIN <span>{child.metrics.asin}</span></>}
                {child.metrics.asin && child.metrics.sku && " · "}
                {child.metrics.sku && <>SKU <span>{child.metrics.sku}</span></>}
              </span>
            )}
            <span className="mt-1 block truncate text-[13px] font-medium leading-tight text-zinc-200">
              {child.label}
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-normal text-zinc-500">
              <span>{fmtEur(child.metrics.avgSellingPrice)}</span>
              {unitCogs !== null && <span>COGS/u {fmtEur(unitCogs)}</span>}
              {child.metrics.hasStockData && (
                <span className={`inline-flex items-center gap-1 ${stockClass}`}>
                  <TrendingUp size={11} /> FBA stock: {child.metrics.stock.toLocaleString("it-IT", { useGrouping: "always" })}
                </span>
              )}
            </span>
          </span>
        </div>
        {groupBy === "product" && (
          <button
            onClick={() => setMovingId(child.key)}
            className="ml-2 text-[10px] text-accent-blue bg-transparent border-none cursor-pointer underline"
          >
            Sposta in un altro prodotto…
          </button>
        )}
        {movingId === child.key && (
          <span className="ml-2">
            <input
              aria-label="ID prodotto destinazione"
              value={targetProductId}
              onChange={(e) => setTargetProductId(e.target.value)}
              placeholder="ID prodotto destinazione"
              className="text-[10px] w-40 bg-bg-base border border-bg-border rounded px-1 py-0.5 text-zinc-300"
            />
            <button
              onClick={() => handleMove(child.metrics.identifierId)}
              className="text-[10px] ml-1 text-zinc-300 hover:text-white"
            >
              OK
            </button>
          </span>
        )}
      </>
    );
  };

  return (
    <div className="bg-bg-card rounded-xl border border-bg-border text-zinc-300 shadow-sm overflow-hidden">
      <div className="flex flex-wrap justify-between items-center gap-2 px-3 py-3 md:px-4 border-b border-bg-border/70">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-2 text-xs font-semibold text-zinc-600">
            <Table2 size={14} className="text-accent-blue" />
            Prodotti
          </span>
          <span className="hidden sm:inline text-[10px] text-zinc-500">
            Performance per canale e prodotto
          </span>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
          <div className="relative w-full sm:w-auto">
            <Search
              size={13}
              className="absolute left-2 top-1/2 -translate-y-1/2 text-zinc-500"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cerca..."
              className="h-9 w-full rounded-lg border border-bg-border bg-bg-base pl-7 pr-2 text-xs text-zinc-300 outline-none focus:border-accent-primary sm:h-8 sm:w-40"
            />
          </div>
          <div className="inline-flex rounded-lg border border-bg-border overflow-hidden text-xs font-medium">
            <button
              type="button"
              aria-pressed={viewMode === "product"}
              onClick={() => setViewMode("product")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 transition-colors ${viewMode === "product" ? "bg-accent-primary/15 text-accent-primary" : "text-zinc-400 hover:bg-bg-hover"}`}
            >
              <Package size={13} /> Prodotto
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "orders"}
              onClick={() => setViewMode("orders")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 border-l border-bg-border transition-colors ${viewMode === "orders" ? "bg-accent-primary/15 text-accent-primary" : "text-zinc-400 hover:bg-bg-hover"}`}
            >
              <ShoppingCart size={13} /> Ordini
            </button>
          </div>
          {viewMode === "product" && (
            <div
              className="hidden overflow-hidden rounded-lg border border-bg-border text-xs font-medium md:inline-flex"
              aria-label="Densità tabella prodotti"
            >
              <button
                type="button"
                aria-pressed={tableLayout === "summary"}
                onClick={() => setTableLayout("summary")}
                className={`px-2.5 py-1.5 transition-colors ${tableLayout === "summary" ? "bg-accent-blue/12 text-accent-blue" : "text-zinc-400 hover:bg-bg-hover"}`}
              >
                KPI essenziali
              </button>
              <button
                type="button"
                aria-pressed={tableLayout === "complete"}
                onClick={() => setTableLayout("complete")}
                className={`border-l border-bg-border px-2.5 py-1.5 transition-colors ${tableLayout === "complete" ? "bg-accent-blue/12 text-accent-blue" : "text-zinc-400 hover:bg-bg-hover"}`}
              >
                Tutte le metriche
              </button>
            </div>
          )}
          {viewMode === "product" && (
            <label className="flex items-center gap-1.5 text-xs text-zinc-400">
              <span>Ordina</span>
              <select
                aria-label="Ordina prodotti"
                value={`${advertisingSort.column}-${advertisingSort.direction}`}
                onChange={(event) => {
                  const [column, direction] = event.target.value.split("-") as [
                    AdvertisingSortColumn,
                    AdvertisingSortDirection,
                  ];
                  setAdvertisingSort({ column, direction });
                }}
                className="h-8 rounded-lg border border-bg-border bg-bg-card px-2 text-zinc-700 shadow-sm focus:border-accent-primary focus:outline-none"
              >
                <option value="ACOS-asc">ACOS: più basso</option>
                <option value="ACOS-desc">ACOS: più alto</option>
                <option value="TACOS-asc">TACOS: più basso</option>
                <option value="TACOS-desc">TACOS: più alto</option>
              </select>
            </label>
          )}
          {viewMode === "product" && (
            <label className="text-xs text-zinc-400">
              <span className="mr-1.5">Raggruppa per</span>
              <select
                aria-label="Raggruppa per"
                value={groupBy}
                onChange={(e) => onGroupByChange(e.target.value as GroupBy)}
                className="bg-bg-card border border-bg-border rounded-lg px-2 py-1 text-zinc-700 shadow-sm focus:outline-none focus:border-accent-primary"
              >
                <option value="marketplace">Marketplace</option>
                <option value="product">Prodotto</option>
                <option value="brand">Brand</option>
                <option value="paese">Paese</option>
              </select>
            </label>
          )}
          <div className="relative">
            <button
              onClick={handleInsightToggle}
              className="inline-flex items-center gap-1.5 rounded-lg border border-bg-border px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:bg-bg-hover transition-colors"
            >
              <Sparkles size={13} /> Insight AI
            </button>
            {insightOpen && (
              <div className="absolute right-0 top-full mt-1 z-30 w-80 max-h-96 overflow-y-auto rounded-lg border border-bg-border bg-bg-card shadow-xl p-3 text-[11.5px] text-zinc-300">
                <div className="flex items-center justify-between mb-2">
                  <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                    <Sparkles size={11} className="text-accent-primary" /> Insight AI
                  </span>
                  {!insightLoading && (insightReply || insightError) && (
                    <button
                      onClick={fetchInsight}
                      title="Rigenera"
                      className="flex items-center gap-1 text-[10px] text-zinc-500 hover:text-accent-primary transition-colors bg-transparent border-none cursor-pointer"
                    >
                      <RotateCcw size={11} /> Rigenera
                    </button>
                  )}
                </div>
                {insightLoading ? (
                  <div className="flex items-center gap-1.5 text-zinc-500 py-4 justify-center">
                    <Loader2 size={13} className="animate-spin text-accent-primary" /> Analizzando i dati…
                  </div>
                ) : insightError ? (
                  <p className="text-accent-red">{insightError}</p>
                ) : insightReply ? (
                  <div className="space-y-0.5">{renderMarkdown(insightReply)}</div>
                ) : null}
              </div>
            )}
          </div>
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-bg-border px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:bg-bg-hover transition-colors"
          >
            <Download size={13} /> Esporta
          </button>
          <div className={`relative hidden md:block ${tableLayout === "summary" ? "md:hidden" : ""}`}>
            <button
              onClick={() => setColumnsPickerOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-bg-border px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:bg-bg-hover transition-colors"
            >
              <Columns3 size={13} /> Colonne
            </button>
            {columnsPickerOpen && (
              <div className="absolute right-0 top-full mt-1 z-30 w-56 max-h-72 overflow-y-auto rounded-lg border border-bg-border bg-bg-card shadow-xl p-2 space-y-1">
                {COLUMNS.slice(1).map((c) => (
                  <label
                    key={c}
                    className="flex items-center gap-2 px-2 py-1 text-xs text-zinc-300 rounded hover:bg-bg-hover cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={!hiddenColumns.has(c)}
                      onChange={() => toggleColumn(c)}
                      aria-label={c}
                    />
                    {c}
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {viewMode === "product" && groupBy === "marketplace" && (
        <div className="flex flex-wrap items-center gap-2 border-b border-bg-border/70 bg-bg-hover/40 px-3 py-2 text-[10px] text-zinc-500 md:px-4">
          <span className="font-semibold uppercase tracking-wider text-zinc-500">Vista</span>
          <span className="rounded-full border border-accent-amber/30 bg-accent-amber/10 px-2.5 py-1 font-semibold text-accent-amber">
            Marketplace → Prodotti
          </span>
          <span>Espandi un paese per vedere prodotti, ASIN e SKU separati.</span>
          <span className="ml-auto rounded-full border border-bg-border bg-bg-card px-2.5 py-1">
            {filteredRows.length} marketplace · {filteredRows.reduce((total, row) => total + (row.children?.length ?? 0), 0)} listing
          </span>
          <span className="rounded-full border border-accent-blue/20 bg-accent-blue/5 px-2.5 py-1 font-medium text-accent-blue">
            {tableLayout === "summary" ? "KPI essenziali" : "Vista completa"}
          </span>
        </div>
      )}

      {viewMode === "orders" ? (
        <div className="overflow-x-auto rounded-b-lg">
          <table className="w-full border-collapse text-[11.5px]">
            <thead>
              <tr className="text-[9px] uppercase tracking-wider text-zinc-500 text-left bg-bg-hover border-b border-bg-border">
                <th className="px-2.5 py-2.5 font-medium">Data</th>
                <th className="px-2.5 py-2.5 font-medium">Ordine</th>
                <th className="px-2.5 py-2.5 font-medium">Marketplace</th>
                <th className="px-2.5 py-2.5 font-medium">Articoli</th>
                <th className="px-2.5 py-2.5 font-medium">Totale</th>
                <th className="px-2.5 py-2.5 font-medium">Stato</th>
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center">
                    <PackageSearch
                      size={26}
                      className="mx-auto mb-2 text-zinc-400"
                    />
                    <p className="text-sm font-medium text-zinc-600">
                      {ordersLoading
                        ? "Caricamento ordini…"
                        : "Nessun ordine nel periodo selezionato"}
                    </p>
                  </td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr key={o.id} className="border-b border-bg-border/60">
                    <td className="px-2.5 py-2.5">
                      {new Date(o.purchaseDate).toLocaleDateString("it-IT")}
                    </td>
                    <td className="px-2.5 py-2.5">{o.amazonOrderId}</td>
                    <td className="px-2.5 py-2.5">
                      {MARKETPLACE_LABEL[o.marketplace] ?? o.marketplace}
                    </td>
                    <td className="px-2.5 py-2.5">{o.items.length}</td>
                    <td className="px-2.5 py-2.5 font-semibold">
                      {fmtEur(o.itemTotal)}
                    </td>
                    <td className="px-2.5 py-2.5">{o.orderStatus}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-b-lg md:overflow-x-auto">
          <p className="px-3 pb-1 pt-3 text-[10px] text-zinc-500 md:hidden">
            Tocca un prodotto per vedere tutte le metriche e il dettaglio per canale.
          </p>
          <table className={`block w-full border-separate text-[11.5px] md:table md:border-collapse ${tableLayout === "summary" ? "md:w-full md:min-w-[1040px] md:table-fixed" : "md:w-max md:min-w-[2820px]"}`}>
            <thead className="hidden md:table-header-group">
              <tr className="text-[9px] uppercase tracking-wider text-zinc-500 text-left bg-bg-hover/80 border-b border-bg-border">
                <th
                  className={`${identityColumnClass} sticky left-0 z-20 bg-bg-hover/95 px-4 py-3 text-left text-[11px] font-semibold text-zinc-500`}
                  rowSpan={2}
                >
                  Marketplace / Prodotto
                </th>
                {COLUMN_GROUPS.map(({ label, className, columns }) => {
                  const visibleCount = columns.filter(
                    (c) => !effectiveHiddenColumns.has(c),
                  ).length;
                  if (visibleCount === 0) return null;
                  return (
                    <th
                      key={label}
                      className={`border-l border-bg-border/70 px-3 py-2 text-center text-[10px] font-semibold ${className}`}
                      colSpan={visibleCount}
                    >
                      {label}
                    </th>
                  );
                })}
              </tr>
              <tr className="bg-bg-hover text-right text-zinc-500 border-b border-bg-border">
                {COLUMNS.slice(1)
                  .filter((c) => !effectiveHiddenColumns.has(c))
                  .map((c) => {
                    const isSortable = c === "ACOS" || c === "TACOS";
                    const isActive = isSortable && advertisingSort.column === c;
                    return (
                      <th
                        key={c}
                        aria-label={c}
                        aria-sort={isActive ? (advertisingSort.direction === "asc" ? "ascending" : "descending") : undefined}
                        className={`${metricColumnClasses[c] ?? ""} border-l border-bg-border/70 px-2 py-3 text-right text-[11px] font-medium leading-tight`}
                      >
                        {isSortable ? (
                          <button
                            type="button"
                            onClick={() => toggleAdvertisingSort(c)}
                            title={`Ordina ${c} dal valore ${isActive && advertisingSort.direction === "asc" ? "più alto" : "più basso"}`}
                            className={`ml-auto inline-flex items-center gap-1 rounded px-1.5 py-1 transition-colors ${isActive ? "bg-accent-purple/15 font-semibold text-accent-purple" : "text-zinc-500 hover:bg-bg-card hover:text-zinc-300"}`}
                          >
                            {c}
                            {isActive ? (
                              advertisingSort.direction === "asc" ? <ArrowUp aria-hidden="true" size={11} /> : <ArrowDown aria-hidden="true" size={11} />
                            ) : <ArrowUpDown aria-hidden="true" size={11} />}
                          </button>
                        ) : c}
                      </th>
                    );
                  })}
              </tr>
            </thead>
            <tbody className="block space-y-2 p-2 md:table-row-group md:space-y-0 md:p-0">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={COLUMNS.length - effectiveHiddenColumns.size}
                    className="py-14 text-center"
                  >
                    <PackageSearch
                      size={26}
                      className="mx-auto mb-2 text-zinc-400"
                    />
                    <p className="text-sm font-medium text-zinc-600">
                      Nessun dato nel periodo selezionato
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-500">
                      Prova a cambiare periodo o marketplace.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredRows.map((entry) => {
                  const isOpen = expanded.has(entry.key);
                  return (
                    <Fragment key={entry.key}>
                      <MetricRow
                        label={parentLabel(entry, isOpen)}
                        metrics={entry.metrics}
                        hiddenColumns={effectiveHiddenColumns}
                        identityColumnClass={identityColumnClass}
                        metricColumnClasses={metricColumnClasses}
                        mobileExpanded={isOpen}
                        tone={groupBy === "marketplace" ? "marketplace" : "default"}
                      />
                      {isOpen &&
                        entry.children?.map((child) => (
                          <MetricRow
                            key={child.key}
                            label={childLabel(child)}
                            metrics={child.metrics}
                            isChild
                            hiddenColumns={effectiveHiddenColumns}
                            identityColumnClass={identityColumnClass}
                            metricColumnClasses={metricColumnClasses}
                            mobileExpanded
                            vatEditor={
                              child.metrics.identifierId ? (
                                <VatRateEditor
                                  identifierId={child.metrics.identifierId}
                                  initialRate={child.metrics.vatRate}
                                  onSave={handleVatRateSave}
                                />
                              ) : undefined
                            }
                          />
                        ))}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
