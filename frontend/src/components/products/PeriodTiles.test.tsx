import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { formatDateToIso, addDays } from "@/lib/periodUtils";
import PeriodTiles, { sumAggregate } from "./PeriodTiles";
import type { ProductPerformanceRow } from "@/lib/api";
import { buildHourlyPace, hourlyByDate, type PacePoint } from "@/lib/hourlyPace";

/** Hour-by-hour sales as the home page passes them: 10 September 2026, 12:00. */
function hourlyData(points: PacePoint[]) {
  const clock = { date: "2026-09-10", hour: 12, minute: 0 };
  return { pace: buildHourlyPace(points, clock), clock, byDate: hourlyByDate(points) };
}

const setPreset = vi.fn();
let mockCompareMode: "none" | "previous_period" | "same_period_last_year" = "none";
vi.mock("@/hooks/usePeriodFilter", () => ({
  usePeriodFilter: () => ({ state: { preset: "yesterday", from: "", to: "", compareMode: mockCompareMode }, setPreset, setDateRange: vi.fn(), setCompareMode: vi.fn(), reset: vi.fn() }),
}));

let mockMarketplace = "all";
vi.mock("@/hooks/useMarketplaceFilter", () => ({
  useMarketplaceFilter: () => ({ marketplace: mockMarketplace, setMarketplace: vi.fn() }),
}));

let mockSelectedAccountId: string | null = null;
vi.mock("@/hooks/useAmazonAccount", () => ({
  useAmazonAccount: () => ({ selectedAccountId: mockSelectedAccountId }),
}));

const mockGet = vi.fn(async (_params: unknown): Promise<{ groups: { product: { id: string; name: string; brand: string | null }; rows: never[]; aggregate: ProductPerformanceRow }[] }> => ({
  groups: [{
    product: { id: "p1", name: "X", brand: null },
    rows: [],
    aggregate: { identifierId: "i1", asin: "", marketplace: "ALL", sku: null, units: 5, sales: 100, promo: 0, refundsAmount: 0, refundsCount: 0, refundPct: 0, adsSpend: 5, realAcos: 0.05, amazonFees: 15, hasRealFees: true, hasRealCogs: true, cogs: 20, stock: 10, hasStockData: true, grossProfit: 60, netProfit: 60, estimatedPayout: 80, margin: 0.6, roi: 3, avgSellingPrice: 20, bsr: null, vatAmount: 12 },
  }],
}));
const mockProducts = vi.fn(async (_params: unknown): Promise<{
  products: { grossRevenue: number; unitsSold: number }[];
  kpis: {
    totalGross: number;
    totalNet: number;
    totalAdSpend: number;
    redcareAdSpend: number;
    redcareShippingCost?: number;
    redcareCogs?: number;
  };
}> => ({
  products: [{ grossRevenue: 40, unitsSold: 2 }],
  kpis: { totalGross: 40, totalNet: 35, totalAdSpend: 99, redcareAdSpend: 6 },
}));
const mockTimeseries = vi.fn(async (_params: unknown) => [] as { time: string; revenue: number; count: number }[]);
const mockAmazonSummary = vi.fn(async (_params: unknown) => ({
  totalRevenue: 100,
  netRevenue: 100,
  orderCount: 4,
  unitsSold: 5,
  refunds: 0,
  refundCount: 0,
  adSpend: 5,
  acos: 5,
  estimatedPayout: 100,
  byMarketplace: {},
}));
const mockPpcBillingCycle = vi.fn(async (_params: unknown) => ({
  threshold: 500,
  cycles: [{
    accountId: "acc-1", accountName: "Amazon EU", threshold: 500,
    accumulatedSpend: 412.8, carryOver: 0, progressPct: 82.6, remaining: 87.2,
    status: "accumulating" as const, chargeReason: null, averageDailySpend7d: 46.8,
    estimatedDaysToThreshold: 4, updatedThrough: "2026-09-24",
    lastCharge: { invoiceId: "IT-INV-1", date: "2026-09-18", amount: 500, totalAmount: 610, source: "financial_events" as const },
    daily: [{ date: "2026-09-24", spend: 48.2, cumulative: 412.8 }],
  }],
}));
const mockRedcareList = vi.fn(async (_params: unknown): Promise<{ entries: unknown[]; total: number }> => { throw new Error("not configured"); });
vi.mock("@/lib/api", () => ({
  api: {
    productPerformance: { get: (params: unknown) => mockGet(params) },
    products: (params: unknown) => mockProducts(params),
    amazon: {
      summary: (params: unknown) => mockAmazonSummary(params),
      timeseries: (params: unknown) => mockTimeseries(params),
      ppcBillingCycle: (params: unknown) => mockPpcBillingCycle(params),
    },
    marketingRedcare: { listAdSpend: (params: unknown) => mockRedcareList(params) },
  },
}));

describe("PeriodTiles", () => {
  beforeEach(() => { mockGet.mockClear(); mockProducts.mockClear(); mockAmazonSummary.mockClear(); mockAmazonSummary.mockResolvedValue({ totalRevenue: 100, netRevenue: 100, orderCount: 4, unitsSold: 5, refunds: 0, refundCount: 0, adSpend: 5, acos: 5, estimatedPayout: 100, byMarketplace: {} }); mockRedcareList.mockClear(); mockRedcareList.mockRejectedValue(new Error("not configured")); mockTimeseries.mockClear(); mockTimeseries.mockResolvedValue([]); mockPpcBillingCycle.mockClear(); setPreset.mockClear(); mockMarketplace = "all"; mockSelectedAccountId = null; mockCompareMode = "none"; });

  it("fetches 5 fixed presets independently of the active period", async () => {
    render(<PeriodTiles />);
    expect(await screen.findAllByText(/€/)).not.toHaveLength(0);
    expect(mockGet).toHaveBeenCalledTimes(5);
  });

  it("clicking the Margine pulito box explains the calculation without changing the period", async () => {
    render(<PeriodTiles />);
    await vi.waitFor(() => expect(screen.getAllByText("€ 95,00")).toHaveLength(5));
    fireEvent.click(screen.getAllByRole("button", { name: /come è calcolato: margine pulito/i })[0]);
    const dialog = screen.getByRole("dialog", { name: "Margine pulito" });
    expect(dialog).toHaveTextContent("Fee Amazon");
    expect(dialog).toHaveTextContent("Merce (COGS)");
    expect(setPreset).not.toHaveBeenCalled();
  });

  it("clicking a tile sets the global period preset", async () => {
    const user = userEvent.setup();
    render(<PeriodTiles />);
    await screen.findAllByText(/€/);
    await user.click(screen.getByRole("button", { name: /oggi/i }));
    expect(setPreset).toHaveBeenCalledWith("today");
  });

  it("highlights the tile matching the current global preset via its border class", async () => {
    render(<PeriodTiles />);
    await screen.findAllByText(/€/);
    const yesterdayTile = screen.getByRole("button", { name: /ieri/i });
    const todayTile = screen.getByRole("button", { name: /oggi/i });
    expect(yesterdayTile).toHaveClass("border-accent-primary");
    expect(todayTile).not.toHaveClass("border-accent-primary");
  });

  it("scopes every tile fetch to the globally selected Amazon marketplace", async () => {
    mockMarketplace = "AMAZON_DE";
    render(<PeriodTiles />);
    await screen.findAllByText(/€/);
    expect(mockGet).toHaveBeenCalledTimes(5);
    for (const [params] of mockGet.mock.calls as [any][]) {
      expect(params.marketplace).toBe("DE");
    }
  });

  it("requests amazonAccountId=ALL when no account is explicitly selected (dashboard default)", async () => {
    render(<PeriodTiles />);
    await screen.findAllByText(/€/);
    for (const [params] of mockGet.mock.calls as [any][]) {
      expect(params.amazonAccountId).toBe("ALL");
    }
    for (const [params] of mockAmazonSummary.mock.calls as [any][]) {
      expect(params.amazonAccountId).toBe("ALL");
    }
    expect(mockPpcBillingCycle).toHaveBeenCalledWith({ amazonAccountId: "ALL" });
  });

  it("uses the live Amazon summary for dashboard revenue and units", async () => {
    mockAmazonSummary
      .mockResolvedValueOnce({ totalRevenue: 415.43, netRevenue: 415.43, orderCount: 34, unitsSold: 37, refunds: 0, refundCount: 0, adSpend: 92.6, acos: 22.3, estimatedPayout: 415.43, byMarketplace: {} })
      .mockResolvedValue({ totalRevenue: 100, netRevenue: 100, orderCount: 4, unitsSold: 5, refunds: 0, refundCount: 0, adSpend: 5, acos: 5, estimatedPayout: 100, byMarketplace: {} });

    render(<PeriodTiles />);

    // €415.43 Amazon live + €40 from the Shopify/Redcare side of the tile.
    expect(await screen.findByText("€ 455,43")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /oggi/i })).toHaveTextContent("39 unità");
  });

  it("shows the Adspay score from the last ads invoice charge only in the Oggi tile", async () => {
    render(<PeriodTiles />);
    const adspay = await screen.findByRole("progressbar", { name: /adspay/i });
    expect(adspay).toHaveAttribute("aria-valuenow", "83");
    expect(screen.getByText("dal 18 set")).toBeInTheDocument();
    expect(screen.getByText("mancano € 87,20 al limite")).toBeInTheDocument();
    expect(screen.getAllByRole("progressbar", { name: /adspay/i })).toHaveLength(1);
  });

  it("requests only the selected account's id once one is chosen from the switcher", async () => {
    mockSelectedAccountId = "acc-123";
    render(<PeriodTiles />);
    await screen.findAllByText(/€/);
    for (const [params] of mockGet.mock.calls as [any][]) {
      expect(params.amazonAccountId).toBe("acc-123");
    }
  });

  it("includes Shopify/Redcare net revenue in the net profit card", async () => {
    render(<PeriodTiles />);
    await vi.waitFor(() => expect(screen.getAllByText("€ 95,00")).toHaveLength(5));
  });

  it("shows a green Amazon Real ACOS dot below 10% on every period tab", async () => {
    render(<PeriodTiles />);

    const dots = await screen.findAllByRole("status", {
      name: /Amazon Real ACOS 5,0%: sotto il 10%/i,
    });
    expect(dots).toHaveLength(5);
    for (const dot of dots) expect(dot).toHaveClass("bg-emerald-500");
  });

  it("shows a red Amazon Real ACOS dot at 10% or above", async () => {
    const highAcosAggregate = {
      identifierId: "i1", asin: "", marketplace: "ALL", sku: null,
      units: 5, sales: 100, promo: 0, refundsAmount: 0, refundsCount: 0,
      refundPct: 0, adsSpend: 10, realAcos: 0.10, amazonFees: 15,
      hasRealFees: true, hasRealCogs: true, cogs: 20, stock: 10,
      hasStockData: true, grossProfit: 55, netProfit: 55,
      estimatedPayout: 80, margin: 0.55, roi: 2.75,
      avgSellingPrice: 20, bsr: null, vatAmount: 12,
    } satisfies ProductPerformanceRow;
    for (let i = 0; i < 5; i += 1) {
      mockGet.mockResolvedValueOnce({
        groups: [{
          product: { id: "p1", name: "X", brand: null },
          rows: [],
          aggregate: highAcosAggregate,
        }],
      });
    }

    render(<PeriodTiles />);

    const dots = await screen.findAllByRole("status", {
      name: /Amazon Real ACOS 10,0%: almeno il 10%/i,
    });
    expect(dots).toHaveLength(5);
    for (const dot of dots) expect(dot).toHaveClass("bg-red-500");
  });

  it("adds Redcare marketplace Ads to the Ads and total-cost fields", async () => {
    render(<PeriodTiles />);
    await vi.waitFor(() => expect(screen.getAllByText("€ 11,00")).toHaveLength(5));
    expect(screen.getAllByText("€ 46,00")).toHaveLength(5);
  });

  it("labels the tile as incasso, Amazon payout and net margin", async () => {
    render(<PeriodTiles />);
    await vi.waitFor(() => expect(screen.getAllByText("Margine pulito")).toHaveLength(5));
    expect(screen.getAllByText("Incasso (IVA incl.)")).toHaveLength(5);
    expect(screen.getAllByText("Payout Amazon")).toHaveLength(5);
  });

  it("adds Redcare COGS to the total-cost field", async () => {
    for (let i = 0; i < 5; i += 1) {
      mockProducts.mockResolvedValueOnce({
        products: [{ grossRevenue: 40, unitsSold: 2 }],
        kpis: { totalGross: 40, totalNet: 35, totalAdSpend: 99, redcareAdSpend: 6, redcareCogs: 7 },
      });
    }
    render(<PeriodTiles />);
    await vi.waitFor(() => expect(screen.getAllByText("€ 53,00")).toHaveLength(5));
  });

  it("includes Redcare shipping in profit, costs and the dashboard breakdown", async () => {
    for (let i = 0; i < 5; i += 1) {
      mockProducts.mockResolvedValueOnce({
        products: [{ grossRevenue: 40, unitsSold: 2 }],
        kpis: {
          totalGross: 40,
          totalNet: 30.64,
          totalAdSpend: 99,
          redcareAdSpend: 6,
          redcareShippingCost: 4.36,
        },
      });
    }

    render(<PeriodTiles />);

    await vi.waitFor(() => expect(screen.getAllByText("€ 90,64")).toHaveLength(5));
    expect(screen.getAllByText("€ 50,36")).toHaveLength(5);
    expect(screen.getAllByText("Spedizioni Redcare")).toHaveLength(5);

    fireEvent.click(screen.getAllByRole("button", { name: /apri dettaglio/i })[0]);
    expect(screen.getByRole("dialog")).toHaveTextContent("Spedizioni Redcare");
    expect(screen.getByRole("dialog")).toHaveTextContent("€ -4,36");
  });

  it("uses the daily Redcare Ads source when the aggregate KPI differs", async () => {
    mockRedcareList.mockResolvedValue({ entries: [], total: 8 });
    render(<PeriodTiles />);
    await vi.waitFor(() => expect(screen.getAllByText("€ 13,00")).toHaveLength(5));
    expect(screen.getAllByText("€ 93,00")).toHaveLength(5);
    expect(mockRedcareList).toHaveBeenCalled();
  });

  it("fills the VAT tile with the real summed itemTax, one per period card", async () => {
    render(<PeriodTiles />);
    await vi.waitFor(() => expect(screen.getAllByText("€ 12,00")).toHaveLength(5));
  });

  it("falls back to 'all' when the global filter is a Shopify channel, not an Amazon one", async () => {
    mockMarketplace = "SHOPIFY_CH";
    render(<PeriodTiles />);
    await screen.findAllByText(/€/);
    for (const [params] of mockGet.mock.calls as [any][]) {
      expect(params.marketplace).toBe("all");
    }
  });

  it("handles fetch error gracefully without crashing, keeps tiles rendered with placeholder values", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockGet.mockRejectedValueOnce(new Error("API error"));
    render(<PeriodTiles />);
    // All 5 tile labels should still be rendered even if fetch fails
    expect(screen.getByRole("button", { name: /oggi/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ieri/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /7 giorni/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /14 giorni/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /30 giorni/i })).toBeInTheDocument();
    // Verify component stays usable with placeholders when one channel fails:
    // 8 per tile (Incasso, units line, Margine, Costi, Ads, Spedizioni, IVA, Payout).
    expect(screen.getAllByText("—")).toHaveLength(40);
    // Verify error was logged
    await vi.waitFor(() => expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining("[PeriodTiles] Failed to load period tiles:"), expect.any(Error)));
    consoleErrorSpy.mockRestore();
  });

  // Regression test mirroring frontend/src/app/prodotti/page.test.tsx's
  // timezone-fix pattern: presetDateRange used to build ISO dates via
  // `d.toISOString().slice(0, 10)`, which converts to UTC and can shift the
  // date by a day depending on the local timezone offset. It now uses
  // formatDateToIso (local getFullYear/getMonth/getDate), matching the
  // same date math as periodUtils.ts's getDateRangeForPreset.
  // Root-cause regression for the "profit tiles show data on the wrong day"
  // report: the Amazon fetch (mockGet) resolves "today"/"yesterday"/etc. in
  // the BROWSER's local clock via presetDateRange(), then sends explicit
  // from/to dates. The Shopify/Redcare fetch (mockProducts) used to send only
  // `filter: preset` and let the SERVER resolve "today" independently at
  // request time — two separate clocks for the nominally same day, which can
  // disagree right around a day boundary (or if the browser's system
  // timezone differs from the server's Italy-offset assumption). Both calls
  // must be pinned to the exact same from/to for a given preset.
  it("sends the same explicit from/to to both the Amazon and Shopify/Redcare fetches for every preset", async () => {
    render(<PeriodTiles />);
    await screen.findAllByText(/€/);
    await vi.waitFor(() => expect(mockProducts).toHaveBeenCalledTimes(5));

    for (const [params] of mockProducts.mock.calls as [any][]) {
      expect(params.from).toBeTruthy();
      expect(params.to).toBeTruthy();
    }
    // Every from/to pair the Shopify fetch used must appear, unchanged, among
    // the Amazon fetch's from/to pairs — proving both sides share one clock.
    const amazonPairs = new Set(
      (mockGet.mock.calls as [any][]).map(([p]) => `${p.from}|${p.to}`)
    );
    for (const [params] of mockProducts.mock.calls as [any][]) {
      expect(amazonPairs.has(`${params.from}|${params.to}`)).toBe(true);
    }
  });

  it("doesn't fetch comparison periods when compareMode is 'none' (default)", async () => {
    render(<PeriodTiles />);
    await screen.findAllByText(/€/);
    await new Promise(r => setTimeout(r, 0));
    expect(mockGet).toHaveBeenCalledTimes(5);
  });

  it("shows a green + badge on Ricavi netti when the comparison period had lower sales", async () => {
    mockCompareMode = "previous_period";
    const row = (sales: number) => ({ identifierId: "i1", asin: "", marketplace: "ALL", sku: null, units: 5, sales, promo: 0, refundsAmount: 0, refundsCount: 0, refundPct: 0, adsSpend: 5, realAcos: 0.05, amazonFees: 15, hasRealFees: true, hasRealCogs: true, cogs: 20, stock: 10, hasStockData: true, grossProfit: 60, netProfit: 60, estimatedPayout: 80, margin: 0.6, roi: 3, avgSellingPrice: 20, bsr: null, vatAmount: 12 });
    for (let i = 0; i < 5; i++) mockGet.mockResolvedValueOnce({ groups: [{ product: { id: "p1", name: "X", brand: null }, rows: [], aggregate: row(200) }] });
    for (let i = 0; i < 5; i++) mockGet.mockResolvedValueOnce({ groups: [{ product: { id: "p1", name: "X", brand: null }, rows: [], aggregate: row(100) }] });

    render(<PeriodTiles />);
    await screen.findAllByText(/€/);

    await vi.waitFor(() => expect(mockGet).toHaveBeenCalledTimes(10));
    await vi.waitFor(() => expect(screen.getAllByText(/^\+\d/).length).toBeGreaterThan(0));
  });

  it("shows a red − badge on Ricavi netti when the comparison period had higher sales", async () => {
    mockCompareMode = "previous_period";
    const row = (sales: number) => ({ identifierId: "i1", asin: "", marketplace: "ALL", sku: null, units: 5, sales, promo: 0, refundsAmount: 0, refundsCount: 0, refundPct: 0, adsSpend: 5, realAcos: 0.05, amazonFees: 15, hasRealFees: true, hasRealCogs: true, cogs: 20, stock: 10, hasStockData: true, grossProfit: 60, netProfit: 60, estimatedPayout: 80, margin: 0.6, roi: 3, avgSellingPrice: 20, bsr: null, vatAmount: 12 });
    for (let i = 0; i < 5; i++) mockGet.mockResolvedValueOnce({ groups: [{ product: { id: "p1", name: "X", brand: null }, rows: [], aggregate: row(100) }] });
    for (let i = 0; i < 5; i++) mockGet.mockResolvedValueOnce({ groups: [{ product: { id: "p1", name: "X", brand: null }, rows: [], aggregate: row(200) }] });

    render(<PeriodTiles />);
    await screen.findAllByText(/€/);

    await vi.waitFor(() => expect(mockGet).toHaveBeenCalledTimes(10));
    await vi.waitFor(() => expect(screen.getAllByText(/^−\d/).length).toBeGreaterThan(0));
  });

  it("fetches each tile's comparison range via getComparePeriod, not the tile's own range", async () => {
    mockCompareMode = "previous_period";
    render(<PeriodTiles />);
    await screen.findAllByText(/€/);
    await vi.waitFor(() => expect(mockGet).toHaveBeenCalledTimes(10));

    const todayIso = formatDateToIso(new Date());
    const yesterdayIso = formatDateToIso(addDays(new Date(), -1));
    const comparisonCallForToday = (mockGet.mock.calls as [any][]).find(
      ([p]) => p.from === yesterdayIso && p.to === yesterdayIso
    );
    expect(comparisonCallForToday).toBeDefined();
    // The "today" tile's OWN range (today..today) must still have been
    // requested too — the comparison fetch is additive, not a replacement.
    const ownCallForToday = (mockGet.mock.calls as [any][]).find(
      ([p]) => p.from === todayIso && p.to === todayIso
    );
    expect(ownCallForToday).toBeDefined();
  });

  it("switches to the monthly tile set (Mese in corso / Mese scorso) when toggled", async () => {
    const user = userEvent.setup();
    render(<PeriodTiles />);
    await screen.findAllByText(/€/);
    mockGet.mockClear();

    await user.click(screen.getByRole("button", { name: /mensile/i }));

    expect(await screen.findByRole("button", { name: /mese in corso/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /mese scorso/i })).toBeInTheDocument();
    // The daily-only tiles ("7 giorni" etc.) are gone once switched.
    expect(screen.queryByRole("button", { name: /^7 giorni$/i })).not.toBeInTheDocument();
  });

  it("fetches month_to_date and last_month's real date ranges once switched to the monthly set", async () => {
    const user = userEvent.setup();
    render(<PeriodTiles />);
    await screen.findAllByText(/€/);
    mockGet.mockClear();

    await user.click(screen.getByRole("button", { name: /mensile/i }));
    await screen.findByRole("button", { name: /mese in corso/i });
    await vi.waitFor(() => expect(mockGet).toHaveBeenCalled());

    const today = new Date();
    const firstOfMonth = formatDateToIso(new Date(today.getFullYear(), today.getMonth(), 1));
    const todayIso = formatDateToIso(today);
    const firstOfLastMonth = formatDateToIso(new Date(today.getFullYear(), today.getMonth() - 1, 1));
    const lastOfLastMonth = formatDateToIso(new Date(today.getFullYear(), today.getMonth(), 0));

    await vi.waitFor(() => {
      const mtdCall = (mockGet.mock.calls as [any][]).find(([p]) => p.from === firstOfMonth && p.to === todayIso);
      expect(mtdCall).toBeDefined();
      const lastMonthCall = (mockGet.mock.calls as [any][]).find(([p]) => p.from === firstOfLastMonth && p.to === lastOfLastMonth);
      expect(lastMonthCall).toBeDefined();
    });
  });

  it("switches back to the daily set and restores its tiles", async () => {
    const user = userEvent.setup();
    render(<PeriodTiles />);
    await screen.findAllByText(/€/);
    await user.click(screen.getByRole("button", { name: /mensile/i }));
    await screen.findByRole("button", { name: /mese in corso/i });

    await user.click(screen.getByRole("button", { name: /giornaliero/i }));

    expect(await screen.findByRole("button", { name: /^7 giorni$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /mese in corso/i })).not.toBeInTheDocument();
  });

  describe("sparklines", () => {
    it("fetches a daily timeseries for multi-day tiles but not for single-day ones (Oggi/Ieri)", async () => {
      render(<PeriodTiles />);
      await screen.findAllByText(/€/);
      await vi.waitFor(() => expect(mockTimeseries).toHaveBeenCalled());

      // 3 multi-day tiles in the default "days" set: 7/14/30 giorni.
      expect(mockTimeseries).toHaveBeenCalledTimes(3);
      for (const [params] of mockTimeseries.mock.calls as [any][]) {
        expect(params.from).not.toBe(params.to);
      }
    });

    it("renders a sparkline for a multi-day tile once its timeseries resolves", async () => {
      mockTimeseries.mockResolvedValue([
        { time: "2026-09-01", revenue: 10, count: 1 },
        { time: "2026-09-02", revenue: 20, count: 2 },
      ]);
      const { container } = render(<PeriodTiles />);
      await screen.findAllByText(/€/);
      await vi.waitFor(() => expect(container.querySelector("[data-sparkline]")).toBeInTheDocument());
    });

    it("does not render a sparkline for single-day tiles (Oggi/Ieri) without hourly data", async () => {
      mockTimeseries.mockResolvedValue([
        { time: "2026-09-01", revenue: 10, count: 1 },
        { time: "2026-09-02", revenue: 20, count: 2 },
      ]);
      const { container } = render(<PeriodTiles />);
      await screen.findAllByText(/€/);
      await vi.waitFor(() => expect(mockTimeseries).toHaveBeenCalled());
      const oggiTile = screen.getByRole("button", { name: /^oggi$/i });
      expect(oggiTile.querySelector("[data-sparkline]")).not.toBeInTheDocument();
    });

    it("draws Oggi and Ieri hour by hour, each against the day before, with a dot at now on Oggi", () => {
      const hourly = hourlyData([
        { time: "2026-09-10T09:00", revenue: 40 },
        { time: "2026-09-09T11:00", revenue: 70 },
        { time: "2026-09-08T08:00", revenue: 20 },
      ]);
      render(<PeriodTiles hourly={hourly} />);
      const oggi = screen.getByRole("button", { name: /^oggi$/i });
      const ieri = screen.getByRole("button", { name: /^ieri$/i });

      expect(oggi.querySelector("[data-sparkline-compare]")).toBeInTheDocument();
      expect(oggi.querySelector("[data-sparkline-now]")).toBeInTheDocument();
      expect(oggi.querySelector("[data-sparkline-caption]")).toHaveTextContent("oggiieri");
      expect(oggi.querySelector("[data-sparkline-caption]")).toHaveAttribute("title", "oggi, tratteggio ieri, ora per ora");
      expect(ieri.querySelector("[data-sparkline-compare]")).toBeInTheDocument();
      expect(ieri.querySelector("[data-sparkline-now]")).not.toBeInTheDocument();
      expect(ieri.querySelector("[data-sparkline-caption]")).toHaveTextContent("ieril’altro ieri");
    });
  });

  describe("monthly set — Proiezione mese (forecast) and always-on per-tile comparison", () => {
    function fullRow(sales: number): ProductPerformanceRow {
      return {
        identifierId: "i1", asin: "", marketplace: "ALL", sku: null, units: 5, sales, promo: 0,
        refundsAmount: 0, refundsCount: 0, refundPct: 0, adsSpend: 5, realAcos: 0.05, amazonFees: 15,
        hasRealFees: true, hasRealCogs: true, cogs: 20, stock: 10, hasStockData: true,
        grossProfit: 60, netProfit: sales, estimatedPayout: 80, margin: 0.6, roi: 3,
        avgSellingPrice: 20, bsr: null, vatAmount: 12,
      };
    }
    function groupsWith(sales: number) {
      return { groups: [{ product: { id: "p1", name: "X", brand: null }, rows: [], aggregate: fullRow(sales) }] };
    }

    afterEach(() => { vi.useRealTimers(); });

    it("adds a Proiezione mese tile projecting month-to-date run-rate to the full month", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.setSystemTime(new Date(2026, 8, 10)); // 10 September 2026 — 10 days elapsed, 30-day month
      mockProducts.mockResolvedValue({ products: [], kpis: { totalGross: 0, totalNet: 0, totalAdSpend: 0, redcareAdSpend: 0 } });
      mockGet.mockImplementation(async (params: any) => {
        if (params.from === "2026-09-01" && params.to === "2026-09-10") return groupsWith(100);
        return { groups: [] };
      });

      render(<PeriodTiles />);
      fireEvent.click(screen.getByRole("button", { name: /mensile/i }));

      // forecast = 100 (MTD sales) / 10 (days elapsed) * 30 (days in September) = 300
      expect(await screen.findByRole("button", { name: /proiezione mese/i })).toBeInTheDocument();
      await vi.waitFor(() => expect(screen.getAllByText("€ 300,00").length).toBeGreaterThan(0));
    });

    it("compares the forecast against last month's real total, even when compareMode is 'none'", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.setSystemTime(new Date(2026, 8, 10));
      mockProducts.mockResolvedValue({ products: [], kpis: { totalGross: 0, totalNet: 0, totalAdSpend: 0, redcareAdSpend: 0 } });
      mockGet.mockImplementation(async (params: any) => {
        if (params.from === "2026-09-01" && params.to === "2026-09-10") return groupsWith(100); // MTD -> forecast 300
        if (params.from === "2026-08-01" && params.to === "2026-08-31") return groupsWith(200); // last month actual
        return { groups: [] };
      });

      render(<PeriodTiles />);
      fireEvent.click(screen.getByRole("button", { name: /mensile/i }));
      await screen.findByRole("button", { name: /proiezione mese/i });

      // 300 vs 200 => +50,0%
      await vi.waitFor(() => expect(screen.getAllByText("+50,0%").length).toBeGreaterThan(0));
    });

    it("always shows a comparison badge on Oggi vs Ieri in the monthly set, even when compareMode is 'none'", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.setSystemTime(new Date(2026, 8, 10));
      mockProducts.mockResolvedValue({ products: [], kpis: { totalGross: 0, totalNet: 0, totalAdSpend: 0, redcareAdSpend: 0 } });
      mockGet.mockImplementation(async (params: any) => {
        if (params.from === "2026-09-10" && params.to === "2026-09-10") return groupsWith(150); // Oggi
        if (params.from === "2026-09-09" && params.to === "2026-09-09") return groupsWith(100); // Ieri
        if (params.from === "2026-09-08" && params.to === "2026-09-08") return groupsWith(50); // l'altro ieri
        return { groups: [] };
      });
      // Live summary agrees with each period's rows, so the comparison is
      // driven by the rows themselves.
      mockAmazonSummary.mockImplementation(async (params: any) => {
        const sales = params.from === "2026-09-10" ? 150 : params.from === "2026-09-09" ? 100 : 0;
        return { totalRevenue: sales, netRevenue: sales, orderCount: 4, unitsSold: 5, refunds: 0, refundCount: 0, adSpend: 5, acos: 5, estimatedPayout: sales, byMarketplace: {} };
      });

      render(<PeriodTiles />);
      fireEvent.click(screen.getByRole("button", { name: /mensile/i }));
      await screen.findByRole("button", { name: /mese in corso/i });

      // Ieri (100) against the day before (50) is a whole day against a whole day.
      await vi.waitFor(() => expect(screen.getAllByText("+100,0%").length).toBeGreaterThan(0));
    });

    it("compares Oggi with ieri at the same hour, not with the whole of ieri", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.setSystemTime(new Date(2026, 8, 10, 12, 0));
      mockGet.mockImplementation(async (params: any) => {
        if (params.from === "2026-09-10" && params.to === "2026-09-10") return groupsWith(150); // Oggi
        if (params.from === "2026-09-09" && params.to === "2026-09-09") return groupsWith(600); // Ieri, whole day
        return { groups: [] };
      });
      // By 12:00 ieri had sold 100; the other 500 came in the afternoon.
      const hourly = hourlyData([
        { time: "2026-09-10T10:00", revenue: 150 },
        { time: "2026-09-09T10:00", revenue: 100 },
        { time: "2026-09-09T15:00", revenue: 500 },
      ]);

      render(<PeriodTiles hourly={hourly} />);
      fireEvent.click(screen.getByRole("button", { name: /mensile/i }));
      const oggi = await screen.findByRole("button", { name: /^oggi$/i });

      const pill = await vi.waitFor(() => within(oggi).getByTitle("Rispetto a ieri alla stessa ora, fino alle 12:00"));
      expect(pill).toHaveTextContent("+50,0%");
      expect(within(oggi).queryByText("−75,0%")).not.toBeInTheDocument(); // 150 against the whole 600
      // The margin by 12:00 is not known yet: one badge only.
      expect(within(oggi).getAllByText(/^[+−]\d/)).toHaveLength(1);
    });

    it("shows no badge on Oggi until the hourly sales have arrived", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.setSystemTime(new Date(2026, 8, 10, 12, 0));
      mockGet.mockImplementation(async (params: any) =>
        params.from === "2026-09-08" ? groupsWith(50)
        : params.from === "2026-09-10" || params.from === "2026-09-09" ? groupsWith(100)
        : { groups: [] });

      render(<PeriodTiles />);
      fireEvent.click(screen.getByRole("button", { name: /mensile/i }));
      const ieri = await screen.findByRole("button", { name: /^ieri$/i });
      await vi.waitFor(() => expect(within(ieri).getAllByText("+100,0%").length).toBeGreaterThan(0));
      expect(within(screen.getByRole("button", { name: /^oggi$/i })).queryByText(/^[+−]\d/)).not.toBeInTheDocument();
    });
  });

  it("names each tile with its period and short dates, and titles the detail with both", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 8, 10)); // 10 September 2026
    try {
      render(<PeriodTiles />);
      expect(screen.getByRole("button", { name: /^oggi$/i })).toHaveTextContent("Oggi10 set");
      expect(screen.getByRole("button", { name: /^ieri$/i })).toHaveTextContent("Ieri9 set");
      expect(screen.getByRole("button", { name: /^7 giorni$/i })).toHaveTextContent("7 giorni4 – 10 set");
      expect(screen.getByRole("button", { name: /^30 giorni$/i })).toHaveTextContent("30 giorni12 ago – 10 set");

      fireEvent.click(screen.getAllByRole("button", { name: /apri dettaglio/i })[0]);
      expect(screen.getByRole("dialog", { name: "Dettaglio Oggi · 10 set" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows no badge when both the period and its comparison sold nothing", async () => {
    mockCompareMode = "previous_period";
    const zero = { identifierId: "i1", asin: "", marketplace: "ALL", sku: null, units: 0, sales: 0, promo: 0, refundsAmount: 0, refundsCount: 0, refundPct: 0, adsSpend: 0, realAcos: null, amazonFees: 0, hasRealFees: true, hasRealCogs: true, cogs: 0, stock: 0, hasStockData: true, grossProfit: 0, netProfit: 0, estimatedPayout: 0, margin: 0, roi: 0, avgSellingPrice: 0, bsr: null, vatAmount: 0 } as unknown as ProductPerformanceRow;
    mockGet.mockResolvedValue({ groups: [{ product: { id: "p1", name: "X", brand: null }, rows: [], aggregate: zero }] });
    mockAmazonSummary.mockResolvedValue({ totalRevenue: 0, netRevenue: 0, orderCount: 0, unitsSold: 0, refunds: 0, refundCount: 0, adSpend: 0, acos: 0, estimatedPayout: 0, byMarketplace: {} });

    render(<PeriodTiles />);
    await vi.waitFor(() => expect(mockGet).toHaveBeenCalledTimes(10));
    await screen.findAllByText(/€/);
    expect(screen.queryByText(/^[+−]\d/)).not.toBeInTheDocument();
  });

  it("resolves the 'last30' tile's range using local-timezone date math, not UTC", async () => {
    render(<PeriodTiles />);
    await screen.findAllByText(/€/);

    const expectedFrom = formatDateToIso(addDays(new Date(), -29));
    const expectedTo = formatDateToIso(new Date());

    await vi.waitFor(() => {
      const call = mockGet.mock.calls.find(
        ([p]: [any]) => p.from === expectedFrom && p.to === expectedTo
      );
      expect(call).toBeDefined();
    });
  });
});

describe("sumAggregate", () => {
  const row = (overrides: Partial<ProductPerformanceRow>): ProductPerformanceRow => ({
    identifierId: "i", asin: "A", marketplace: "IT", sku: null, units: 1, sales: 10, promo: 0,
    refundsAmount: 0, refundsCount: 0, refundPct: 0, adsSpend: null, realAcos: null, amazonFees: 1,
    hasRealFees: true, hasRealCogs: true, cogs: 2, stock: 3, hasStockData: true,
    grossProfit: 7, netProfit: 7, estimatedPayout: 9, margin: 0.7, roi: 3.5, avgSellingPrice: 10, bsr: null,
    ...overrides,
  });

  it("claims verified data only when EVERY contributing row is verified (AND-logic)", () => {
    // The old OR-logic let a single verified row make the whole total look
    // verified — the exact inversion of the safeguard these flags exist for.
    const mixed = sumAggregate([row({}), row({ hasRealFees: false, hasRealCogs: false, hasStockData: false })])!;
    expect(mixed.hasRealFees).toBe(false);
    expect(mixed.hasRealCogs).toBe(false);
    expect(mixed.hasStockData).toBe(false);
  });

  it("claims verified data when all rows are verified, and still sums the numbers", () => {
    const allReal = sumAggregate([row({}), row({ sales: 30, units: 2 })])!;
    expect(allReal.hasRealFees).toBe(true);
    expect(allReal.hasRealCogs).toBe(true);
    expect(allReal.hasStockData).toBe(true);
    expect(allReal.sales).toBe(40);
    expect(allReal.units).toBe(3);
  });

  it("returns null for an empty row set", () => {
    expect(sumAggregate([])).toBeNull();
  });

  it("sums real vatAmount across rows, treating a missing value as zero", () => {
    const summed = sumAggregate([row({ vatAmount: 10 }), row({ vatAmount: 5 }), row({})])!;
    expect(summed.vatAmount).toBe(15);
  });
});
