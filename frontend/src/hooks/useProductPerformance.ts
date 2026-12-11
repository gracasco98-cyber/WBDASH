"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { ProductPerformanceGroup } from "@/lib/api";
import { buildShopifyMarketplaceRows, type RowEntry } from "@/components/products/ProductsPerformanceTable";
import { isAmazonChannel, amazonChannelCode } from "@/components/dashboard/FilterBar";

export interface DayRange {
  from: string;
  to: string;
}

interface Options {
  /** The days to load, "YYYY-MM-DD". null: nothing to load (e.g. no
   *  comparison period for today). */
  range: DayRange | null;
  /** The global channel filter: "all", an Amazon channel ("AMAZON_DE") or
   *  another channel ("REDCARE_IT"). */
  marketplace: string;
  status: string;
  amazonAccountId: string;
  /** Changing it loads the same period again (a timer on the home). */
  refreshKey?: number;
}

export interface ProductPerformanceData {
  groups: ProductPerformanceGroup[];
  /** The non-Amazon channels, one row each, with their products inside. */
  shopifyRows: RowEntry[];
  isLoading: boolean;
  /** One of the two sources failed: what the other loaded is still shown. */
  hasError: boolean;
  /** Loads again now, e.g. after a product was renamed. */
  reload: () => void;
}

/** Every non-Amazon channel, with its products and its Ads spend. */
async function loadOtherChannels(params: Record<string, string>): Promise<RowEntry[]> {
  const [{ products }, channelDaily] = await Promise.all([api.products(params), api.channelDaily(params)]);
  const adSpendByMarketplace = Object.fromEntries(
    Object.entries(channelDaily.totals)
      .filter(([, total]) => total.adSpend > 0)
      .map(([mp, total]) => [mp, total.adSpend]),
  );
  return buildShopifyMarketplaceRows(products, adSpendByMarketplace);
}

/** Product performance for a period: Amazon products from their own
 *  endpoint, every other channel from the Shopify product stats. An Amazon
 *  channel filter leaves the other channels out, as on the rest of the home. */
export function useProductPerformance({
  range, marketplace, status, amazonAccountId, refreshKey = 0,
}: Options): ProductPerformanceData {
  const [groups, setGroups] = useState<ProductPerformanceGroup[]>([]);
  const [shopifyRows, setShopifyRows] = useState<RowEntry[]>([]);
  const [isLoading, setIsLoading] = useState(range !== null);
  const [hasError, setHasError] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const reload = useCallback(() => setReloadCount((n) => n + 1), []);

  const from = range?.from ?? null;
  const to = range?.to ?? null;

  useEffect(() => {
    if (from === null || to === null) {
      setGroups([]);
      setShopifyRows([]);
      setIsLoading(false);
      setHasError(false);
      return;
    }
    let isCancelled = false;
    setIsLoading(true);
    const isAmazonMp = isAmazonChannel(marketplace);
    const amazonMarketplace = isAmazonMp ? (amazonChannelCode(marketplace) ?? "all") : "all";
    const shopifyParams: Record<string, string> = { filter: "custom", status, from, to };
    if (!isAmazonMp && marketplace !== "all") shopifyParams.marketplace = marketplace;

    // Started inside .then: an error thrown before a request even leaves
    // becomes a failed side, shown with "Riprova", not a crashed table.
    const amazon = Promise.resolve()
      .then(() => api.productPerformance.get({ marketplace: amazonMarketplace, from, to, amazonAccountId }))
      .then(({ groups: loaded }) => loaded);
    const others: Promise<RowEntry[]> = isAmazonMp
      ? Promise.resolve([])
      : Promise.resolve().then(() => loadOtherChannels(shopifyParams));

    Promise.allSettled([amazon, others]).then(([amazonResult, othersResult]) => {
      if (isCancelled) return;
      if (amazonResult.status === "fulfilled") setGroups(amazonResult.value);
      else console.error("[useProductPerformance] Amazon products failed:", amazonResult.reason);
      if (othersResult.status === "fulfilled") setShopifyRows(othersResult.value);
      else console.error("[useProductPerformance] Other channels failed:", othersResult.reason);
      setHasError(amazonResult.status === "rejected" || othersResult.status === "rejected");
      setIsLoading(false);
    });
    return () => { isCancelled = true; };
  }, [from, to, marketplace, status, amazonAccountId, refreshKey, reloadCount]);

  return { groups, shopifyRows, isLoading, hasError, reload };
}
