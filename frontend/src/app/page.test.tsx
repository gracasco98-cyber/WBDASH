import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

// ── next/navigation ── AppHeader (useRouter) and GlobalSidebar (usePathname)
// both call into the App Router hooks, which aren't safe to render outside a
// real Next.js router context — mocked the same way as
// src/app/prodotti/page.test.tsx and src/app/amazon/page.test.tsx.
vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({ push: vi.fn() })),
  usePathname: vi.fn(() => "/"),
}));

// ── useAmazonAccount ── consumed by AppHeader's AmazonAccountSelector.
// needsSelection: false + an account present lets it render immediately
// without throwing (the real hook throws outside an AmazonAccountProvider).
vi.mock("@/hooks/useAmazonAccount", () => ({
  useAmazonAccount: () => ({
    accounts: [{ id: "a1", name: "Account Test", sellerId: "S1", region: "EU" }],
    selectedAccountId: "a1",
    needsSelection: false,
    loading: false,
    selectAccount: vi.fn(),
  }),
}));

// ── usePeriodFilter / useMarketplaceFilter ── the page itself, plus several
// children it renders (GlobalPeriodSelector, MarketplaceFilterSelector,
// PeriodTiles), all consume these hooks directly — mocked once here so every
// consumer shares the same values, following the pattern established in
// src/app/prodotti/page.test.tsx.
const mockUsePeriodFilter = vi.fn();
vi.mock("@/hooks/usePeriodFilter", () => ({
  usePeriodFilter: () => mockUsePeriodFilter(),
}));

const mockUseMarketplaceFilter = vi.fn();
vi.mock("@/hooks/useMarketplaceFilter", () => ({
  useMarketplaceFilter: () => mockUseMarketplaceFilter(),
}));

// ── useSSE ── opens a real EventSource in the browser; jsdom doesn't
// implement EventSource at all, so the unmocked hook throws on mount. This
// page is the only one in the app that wires it up, so no existing test
// establishes a pattern for it — stub to a no-op.
vi.mock("@/hooks/useSSE", () => ({
  useSSE: () => {},
}));

const mockProductPerformanceGet = vi.fn(async (_params: unknown) => ({ groups: [] }));
// The hourly-pace panel has its own tests (HourlyPaceCard.test.tsx) and draws a
// Recharts chart, which needs a ResizeObserver jsdom does not have.
vi.mock("@/components/dashboard/HourlyPaceCard", () => ({
  default: () => <div data-testid="hourly-pace" />,
}));
// Hour-by-hour sales are loaded once by the page, for that panel and the tiles.
const hourlyPaceArgs = vi.fn();
vi.mock("@/hooks/useHourlyPace", () => ({
  useHourlyPace: (options: unknown) => {
    hourlyPaceArgs(options);
    return { pace: null, clock: { date: "2026-09-10", hour: 12, minute: 0 }, hasError: false, byDate: null };
  },
}));

vi.mock("@/lib/api", () => ({
  api: {
    summary: vi.fn(async () => ({ totalRevenue: 0, byMarketplace: {} })),
    timeseries: vi.fn(async () => []),
    orders: vi.fn(async () => ({ orders: [] })),
    syncStatus: vi.fn(async () => ({})),
    hourChannels: vi.fn(async () => []),
    amazon: {
      summary: vi.fn(async () => null),
      timeseries: vi.fn(async () => []),
      products: vi.fn(async () => ({ products: [] })),
      catalogImages: vi.fn(async () => ({})),
      ppcBillingCycle: vi.fn(async () => ({ threshold: 500, cycles: [] })),
    },
    products: vi.fn(async () => ({ products: [] })),
    channelDaily: vi.fn(async () => ({ totals: {} })),
    productPerformance: {
      get: (params: unknown) => mockProductPerformanceGet(params),
      rename: vi.fn(),
      moveIdentifier: vi.fn(),
    },
    mirakl: {
      stuckOrders: vi.fn(async () => ({ stuckOrders: [] })),
    },
    tasks: {
      list: vi.fn(async () => ({ tasks: [] })),
    },
  },
}));

import HomePage from "./page";
import { getDateRangeForPreset } from "@/lib/periodUtils";

describe("HomePage — product BI section", () => {
  beforeEach(() => {
    mockProductPerformanceGet.mockClear();
    mockUsePeriodFilter.mockReturnValue({
      state: { preset: "last30" as const, from: "", to: "", compareMode: "none" as const },
      setPreset: vi.fn(),
      setDateRange: vi.fn(),
      setCompareMode: vi.fn(),
      reset: vi.fn(),
    });
    mockUseMarketplaceFilter.mockReturnValue({ marketplace: "all", setMarketplace: vi.fn() });
  });

  it("renders PeriodTiles and, under them, the products table of the approved mockup", async () => {
    render(<HomePage />);

    // PeriodTiles preset buttons (no product selected)
    expect(await screen.findByRole("button", { name: /oggi/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ieri/i })).toBeInTheDocument();

    // The products panel: titled with the chosen period, grouped by channel
    // first. The full table (every metric, VAT, renames) lives in the
    // Prodotti area now, not here.
    expect(screen.getByRole("heading", { name: /^30 giorni · / })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Canale" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Prodotto" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Paese" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /raggruppa per/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /insight ai/i })).not.toBeInTheDocument();
  });

  it("shows the hourly pace panel under the period tiles, for the selected channel", async () => {
    render(<HomePage />);
    expect(await screen.findByTestId("hourly-pace")).toBeInTheDocument();
    expect(hourlyPaceArgs).toHaveBeenLastCalledWith(
      expect.objectContaining({ marketplace: "all", isAmazonMp: false, isEnabled: true }),
    );
  });

  it("shows one heading for the whole overview, with the period tiles right under it", async () => {
    render(<HomePage />);
    expect(await screen.findByRole("heading", { level: 1, name: "Panoramica vendite" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    // No separate "Business Intelligence" bar or "Confronto periodi" heading any more.
    expect(screen.queryByText(/business intelligence/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Confronto periodi")).not.toBeInTheDocument();
    expect(screen.queryByText("Dati aggiornati in tempo reale")).not.toBeInTheDocument();
  });

  it("keeps the overview visible for someone who had hidden the old Business Intelligence section", async () => {
    localStorage.setItem("dashboard_sections_v3", JSON.stringify({ bi_overview: false, charts: true, products: true }));
    try {
      render(<HomePage />);
      expect(await screen.findByRole("button", { name: /^oggi$/i })).toBeInTheDocument();
      expect(screen.getByTestId("hourly-pace")).toBeInTheDocument();
      // No leftover "show it again" pill for a section that no longer exists.
      expect(screen.queryByRole("button", { name: /bi overview/i })).not.toBeInTheDocument();
    } finally {
      localStorage.removeItem("dashboard_sections_v3");
    }
  });

  it("doesn't clip the period-selector dropdown with an overflow-hidden ancestor", async () => {
    // LOCK-IN: the filter-bar card wraps GlobalPeriodSelector's popover in an
    // `overflow-hidden` ancestor (added for the rounded-corner card look),
    // which visually clips the dropdown to nothing and makes it unclickable
    // once it extends past the card — confirmed live in production.
    const { container } = render(<HomePage />);
    await screen.findByRole("button", { name: /oggi/i });

    // Several "Oggi"-labeled buttons exist (PeriodTiles' own tiles included) —
    // GlobalPeriodSelector's is the one built around the Calendar icon.
    const calendarIcon = container.querySelector("svg.lucide-calendar");
    expect(calendarIcon).not.toBeNull();
    let el: HTMLElement | null = calendarIcon!.closest("button");
    expect(el).not.toBeNull();
    while (el && el !== container) {
      expect(el.className).not.toContain("overflow-hidden");
      el = el.parentElement;
    }
  });

  it("fetches product performance for the chosen period and the one it is compared with", async () => {
    mockProductPerformanceGet.mockClear();
    render(<HomePage />);
    await screen.findByRole("tab", { name: "Canale" });

    // 30 days against the 30 days right before them (the tiles ask for the
    // 30 days too, but never for the period before them).
    const current = getDateRangeForPreset("last30")!;
    const iso = (offsetFromStart: number) => {
      const d = new Date(`${current.from}T12:00:00`);
      d.setDate(d.getDate() + offsetFromStart);
      return d.toLocaleDateString("sv-SE");
    };
    const shared = { marketplace: "all", amazonAccountId: "a1" };
    await vi.waitFor(() => {
      expect(mockProductPerformanceGet).toHaveBeenCalledWith({ ...shared, ...current });
      expect(mockProductPerformanceGet).toHaveBeenCalledWith({ ...shared, from: iso(-30), to: iso(-1) });
    });
  });

  it("translates an Amazon marketplace filter to its Amazon channel code", async () => {
    mockUseMarketplaceFilter.mockReturnValue({ marketplace: "AMAZON_IT", setMarketplace: vi.fn() });

    render(<HomePage />);
    await screen.findByRole("tab", { name: "Canale" });

    await vi.waitFor(() => {
      expect(mockProductPerformanceGet).toHaveBeenCalledWith(
        expect.objectContaining({ marketplace: "IT" })
      );
    });
  });
});
