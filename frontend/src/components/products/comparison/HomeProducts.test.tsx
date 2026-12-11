import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import HomeProducts from "./HomeProducts";
import type { ComparedRow } from "@/lib/productsComparison";

let periodState: Record<string, string>;
vi.mock("@/hooks/usePeriodFilter", () => ({ usePeriodFilter: () => ({ state: periodState }) }));

type Data = { groups: unknown[]; shopifyRows: unknown[]; isLoading: boolean; hasError: boolean; reload: () => void };
const hookCalls = vi.fn();
let byRange: (range: { from: string; to: string } | null) => Data;
vi.mock("@/hooks/useProductPerformance", () => ({
  useProductPerformance: (options: { range: { from: string; to: string } | null }) => {
    hookCalls(options);
    return byRange(options.range);
  },
}));

const panelProps = vi.fn();
vi.mock("./ComparisonPanel", () => ({
  default: (props: { title: string; note: string; rows: ComparedRow[] }) => {
    panelProps(props);
    return <h2>{props.title}</h2>;
  },
}));

const loaded = (sales: number): Data => ({
  groups: [{
    product: { id: "p1", name: "Resveratrolo", brand: null },
    rows: [{ marketplace: "IT", asin: "B1", units: 2, sales, adsSpend: null, amazonFees: 0, cogs: 0, netProfit: 0, grossProfit: 0, estimatedPayout: 0, vatAmount: 0, promo: 0, refundsAmount: 0, refundsCount: 0, stock: 0, hasRealFees: true, hasRealCogs: true, hasStockData: true }],
    aggregate: {},
  }],
  shopifyRows: [],
  isLoading: false,
  hasError: false,
  reload: vi.fn(),
});
const lastPanel = () => panelProps.mock.lastCall?.[0] as { title: string; note: string; rows: ComparedRow[]; hasError: boolean; isLoading: boolean };
const base = { marketplace: "all", status: "all", amazonAccountId: "ALL", refreshKey: 1 };

describe("HomeProducts", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 11, 16, 0));
    periodState = { preset: "yesterday", from: "", to: "", compareMode: "none" };
    hookCalls.mockClear();
    panelProps.mockClear();
    byRange = (range) => loaded(range?.from === "2026-12-10" ? 120 : 100);
  });
  afterEach(() => vi.useRealTimers());

  it("shows yesterday against the day before, each channel next to itself", () => {
    render(<HomeProducts {...base} />);

    expect(hookCalls).toHaveBeenCalledWith(expect.objectContaining({ range: { from: "2026-12-10", to: "2026-12-10" }, refreshKey: 1 }));
    expect(hookCalls).toHaveBeenCalledWith(expect.objectContaining({ range: { from: "2026-12-09", to: "2026-12-09" } }));
    expect(screen.getByRole("heading", { name: "Ieri · giovedì 10 dicembre" })).toBeInTheDocument();
    expect(lastPanel().note).toMatch(/il dato di mercoledì 9 dicembre/);
    const [amazonIt] = lastPanel().rows;
    expect([amazonIt.label, amazonIt.current.sales, amazonIt.previous?.sales]).toEqual(["Amazon.it", 120, 100]);
  });

  it("has no comparison for today and asks for none", () => {
    periodState = { ...periodState, preset: "today" };
    render(<HomeProducts {...base} />);

    expect(hookCalls).toHaveBeenCalledWith(expect.objectContaining({ range: null }));
    expect(lastPanel().note).toMatch(/^Giornata in corso/);
    expect(lastPanel().rows[0].previous).toBeNull();
  });

  it("shows no comparison while it loads, rather than a drop to zero", () => {
    byRange = (range) => (range?.from === "2026-12-09" ? { ...loaded(0), groups: [], isLoading: true } : loaded(120));
    render(<HomeProducts {...base} />);

    expect(lastPanel().rows[0].previous).toBeNull();
    expect(lastPanel().isLoading).toBe(true);
  });

  it("shows no comparison when it failed, and says so", () => {
    byRange = (range) => (range?.from === "2026-12-09" ? { ...loaded(0), groups: [], hasError: true } : loaded(120));
    render(<HomeProducts {...base} />);

    expect(lastPanel().rows[0].previous).toBeNull();
    expect(lastPanel().hasError).toBe(true);
  });

  it("only the chosen period refreshes: the comparison period is over", () => {
    render(<HomeProducts {...base} />);
    const previousCall = hookCalls.mock.calls.find(([options]) => options.range?.from === "2026-12-09")?.[0];
    expect(previousCall.refreshKey).toBeUndefined();
  });
});
