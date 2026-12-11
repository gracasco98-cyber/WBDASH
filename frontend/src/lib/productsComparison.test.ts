import { describe, it, expect } from "vitest";
import type { ProductPerformanceRow } from "@/lib/api";
import type { RowEntry } from "@/components/products/ProductsPerformanceTable";
import { compareRows, channelTag, variation, sortCompared } from "./productsComparison";

const metrics = (over: Partial<ProductPerformanceRow>): ProductPerformanceRow =>
  ({
    marketplace: "IT", units: 0, sales: 0, adsSpend: null, amazonFees: 0, cogs: 0, netProfit: 0,
    costDataAvailable: true, ...over,
  }) as ProductPerformanceRow;

const amazonIt = (sales: number, children: RowEntry["children"] = []): RowEntry => ({
  key: "IT", label: "Amazon.it",
  metrics: metrics({ units: 10, sales, adsSpend: 50, amazonFees: 100, cogs: 200, netProfit: sales / 4 }),
  children,
});
const product = (key: string, sales: number) => ({
  key, label: `Prodotto ${key}`, metrics: metrics({ units: 2, sales, netProfit: sales / 5 }),
});

describe("compareRows", () => {
  it("puts each row's figures next to the same row in the comparison period", () => {
    const [row] = compareRows("marketplace", [amazonIt(1000)], [amazonIt(800)]);

    expect(row.label).toBe("Amazon.it");
    expect(row.tag).toBe("AMZ");
    expect(row.current).toEqual({ units: 10, sales: 1000, ads: 50, fees: 100, cogs: 200, netProfit: 250, marginPct: 25 });
    expect(row.previous?.sales).toBe(800);
  });

  it("matches the products inside a channel by their own key", () => {
    const [row] = compareRows(
      "marketplace",
      [amazonIt(1000, [product("a", 600), product("b", 400)])],
      [amazonIt(800, [product("b", 500)])],
    );

    expect(row.children.map((c) => [c.label, c.current.sales, c.previous?.sales])).toEqual([
      ["Prodotto a", 600, 0],
      ["Prodotto b", 400, 500],
    ]);
  });

  it("keeps a row that sold only in the comparison period, at zero now", () => {
    const shop = { key: "shopify-SITO", label: "Sito", metrics: metrics({ marketplace: "SITO", units: 3, sales: 90 }) };
    const rows = compareRows("marketplace", [amazonIt(1000)], [amazonIt(800), shop]);

    expect(rows.map((r) => [r.label, r.current.sales, r.previous?.sales])).toEqual([
      ["Amazon.it", 1000, 800],
      ["Sito", 0, 90],
    ]);
  });

  it("drops rows with nothing in either period", () => {
    const idle = { key: "p-idle", label: "Fermo", metrics: metrics({}) };
    expect(compareRows("product", [idle], [idle])).toEqual([]);
  });

  it("has no comparison at all when there is no comparison period", () => {
    const [row] = compareRows("marketplace", [amazonIt(1000, [product("a", 600)])], null);
    expect(row.previous).toBeNull();
    expect(row.children[0].previous).toBeNull();
  });

  it("shows costs and margin as unknown on channels without a cost model", () => {
    const temu = { key: "shopify-TEMU_IT", label: "Temu IT", metrics: metrics({ marketplace: "TEMU_IT", units: 1, sales: 20, costDataAvailable: false }) };
    const [row] = compareRows("marketplace", [temu], null);
    expect(row.current).toEqual({ units: 1, sales: 20, ads: null, fees: null, cogs: null, netProfit: null, marginPct: null });
  });

  it("tags the channels: the rows by channel, or the channels inside a product or a country", () => {
    const byProduct = compareRows(
      "product",
      [{ key: "p1", label: "Resveratrolo", metrics: metrics({ sales: 10, units: 1 }), children: [{ key: "p1-DE-x", label: "Amazon.de", metrics: metrics({ marketplace: "DE", sales: 10, units: 1 }) }] },
        { key: "shopify-REDCARE_IT", label: "Redcare IT", metrics: metrics({ marketplace: "REDCARE_IT", sales: 5, units: 1 }) }],
      null,
    );
    expect(byProduct.map((r) => r.tag)).toEqual([null, "RED"]);
    expect(byProduct[0].children[0].tag).toBe("AMZ");

    const [country] = compareRows(
      "paese",
      [{ key: "country-IT", label: "Italia", metrics: metrics({ sales: 5, units: 1 }), children: [{ key: "country-IT-shopify-SITO", label: "Sito", metrics: metrics({ marketplace: "SITO", sales: 5, units: 1 }) }] }],
      null,
    );
    expect(country.tag).toBeNull();
    expect(country.children[0].tag).toBe("SHOP");
  });
});

describe("channelTag", () => {
  it("tells Amazon, Redcare and the channels sold through Shopify apart", () => {
    expect(channelTag("IT")).toBe("AMZ");
    expect(channelTag("DE")).toBe("AMZ");
    expect(channelTag("REDCARE_DE")).toBe("RED");
    expect(channelTag("SITO")).toBe("SHOP");
    expect(channelTag("TEMU_IT")).toBe("SHOP");
  });
});

describe("variation", () => {
  it("is the change in percent of the comparison value", () => {
    expect(variation(120, 100)).toBeCloseTo(20);
    expect(variation(80, 100)).toBeCloseTo(-20);
  });

  it("measures a loss against its size, so a smaller loss reads as an improvement", () => {
    expect(variation(-50, -100)).toBeCloseTo(50);
  });

  it("has none from zero or from an unknown value", () => {
    expect(variation(50, 0)).toBeNull();
    expect(variation(null, 10)).toBeNull();
    expect(variation(10, null)).toBeNull();
  });
});

describe("sortCompared", () => {
  it("sorts by a column, unknown values last, and the products inside too", () => {
    const rows = compareRows(
      "marketplace",
      [amazonIt(1000, [product("a", 100), product("b", 300)]),
        { key: "shopify-TEMU_IT", label: "Temu IT", metrics: metrics({ marketplace: "TEMU_IT", units: 1, sales: 2000, costDataAvailable: false }) }],
      null,
    );

    const byMargin = sortCompared(rows, "netProfit", "desc");
    expect(byMargin.map((r) => r.label)).toEqual(["Amazon.it", "Temu IT"]);
    expect(byMargin[0].children.map((c) => c.label)).toEqual(["Prodotto b", "Prodotto a"]);

    expect(sortCompared(rows, "sales", "asc").map((r) => r.label)).toEqual(["Amazon.it", "Temu IT"]);
  });
});
