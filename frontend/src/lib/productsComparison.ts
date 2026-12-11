import type { ProductPerformanceRow } from "@/lib/api";
import type { RowEntry } from "@/components/products/ProductsPerformanceTable";

/** The home table's groupings: the tabs Canale, Prodotto, Paese. */
export type ComparisonGroupBy = "marketplace" | "product" | "paese";

/** What one row shows. null: not known for that row (channels without a cost
 *  model, products without Ads), rendered "—", never as a made-up zero. */
export interface RowFigures {
  units: number;
  sales: number;
  ads: number | null;
  fees: number | null;
  cogs: number | null;
  netProfit: number | null;
  marginPct: number | null;
}
export type FigureKey = keyof RowFigures;
export type ChannelTag = "AMZ" | "SHOP" | "RED";

export interface ComparedRow {
  key: string;
  label: string;
  /** Set on rows that are a sales channel. */
  tag: ChannelTag | null;
  current: RowFigures;
  /** null: no comparison period (today). Zeros: it sold nothing then. */
  previous: RowFigures | null;
  children: ComparedRow[];
}

type Entry = Pick<RowEntry, "key" | "label" | "metrics"> & { children?: Entry[] };

/** A row absent in one period sold nothing then: zeros, except what is
 *  unknown for that row in the other period, which stays unknown. */
const nothingLike = (other: RowFigures): RowFigures => ({
  units: 0,
  sales: 0,
  ads: other.ads === null ? null : 0,
  fees: other.fees === null ? null : 0,
  cogs: other.cogs === null ? null : 0,
  netProfit: other.netProfit === null ? null : 0,
  marginPct: null,
});

export function channelTag(marketplace: string): ChannelTag {
  if (/^[A-Z]{2}$/.test(marketplace)) return "AMZ";
  if (marketplace.startsWith("REDCARE")) return "RED";
  return "SHOP";
}

function figuresOf(m: ProductPerformanceRow): RowFigures {
  const hasCosts = m.costDataAvailable !== false;
  return {
    units: m.units,
    sales: m.sales,
    ads: m.adsSpend ?? null,
    fees: hasCosts ? m.amazonFees : null,
    cogs: hasCosts ? m.cogs : null,
    netProfit: hasCosts ? m.netProfit : null,
    marginPct: hasCosts && m.sales > 0 ? (m.netProfit / m.sales) * 100 : null,
  };
}

const isEmpty = (f: RowFigures | null) => !f || (f.units === 0 && f.sales === 0 && !f.ads);

/** Top rows are channels when grouped by channel, and the non-Amazon
 *  channels that the product grouping lists on their own. A row's children
 *  are channels exactly when the row itself isn't one. */
const isChannelRow = (groupBy: ComparisonGroupBy, key: string) =>
  groupBy === "marketplace" || key.startsWith("shopify-");

function pair(
  current: Entry[],
  previous: Entry[] | null,
  tagOf: (entry: Entry) => ChannelTag | null,
  childTag: (entry: Entry) => boolean,
): ComparedRow[] {
  const before = new Map((previous ?? []).map((e) => [e.key, e]));
  const now = new Set(current.map((e) => e.key));
  const onlyBefore = (previous ?? []).filter((e) => !now.has(e.key));
  const build = (entry: Entry, nowEntry: Entry | null, prevEntry: Entry | null): ComparedRow => {
    const tagChildren = childTag(entry);
    const nowFigures = nowEntry ? figuresOf(nowEntry.metrics) : null;
    const prevFigures = prevEntry ? figuresOf(prevEntry.metrics) : null;
    // At least one of the two exists: build() is only called with a row.
    const known = (nowFigures ?? prevFigures) as RowFigures;
    return {
      key: entry.key,
      label: entry.label,
      tag: tagOf(entry),
      current: nowFigures ?? nothingLike(known),
      previous: previous === null ? null : (prevFigures ?? nothingLike(known)),
      children: pair(
        nowEntry?.children ?? [],
        previous === null ? null : (prevEntry?.children ?? []),
        (child) => (tagChildren ? channelTag(child.metrics.marketplace) : null),
        () => false,
      ),
    };
  };
  return [
    ...current.map((e) => build(e, e, before.get(e.key) ?? null)),
    ...onlyBefore.map((e) => build(e, null, e)),
  ].filter((row) => !(isEmpty(row.current) && isEmpty(row.previous)));
}

/** The rows of the period next to the same rows of the comparison period. */
export function compareRows(
  groupBy: ComparisonGroupBy,
  current: Entry[],
  previous: Entry[] | null,
): ComparedRow[] {
  return pair(
    current,
    previous,
    (e) => (isChannelRow(groupBy, e.key) ? channelTag(e.metrics.marketplace) : null),
    (e) => !isChannelRow(groupBy, e.key),
  );
}

/** Change in percent of the comparison value; null from zero or unknown. A
 *  loss is measured against its size, so a smaller loss reads as a gain. */
export function variation(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

/** Sorted copy by one column (products inside too); unknown values last. */
export function sortCompared(rows: ComparedRow[], key: FigureKey, direction: "asc" | "desc"): ComparedRow[] {
  const sign = direction === "asc" ? 1 : -1;
  const compare = (a: ComparedRow, b: ComparedRow) => {
    const x = a.current[key];
    const y = b.current[key];
    if (x === null) return y === null ? 0 : 1;
    if (y === null) return -1;
    return (x - y) * sign;
  };
  return [...rows]
    .sort(compare)
    .map((row) => ({ ...row, children: [...row.children].sort(compare) }));
}
