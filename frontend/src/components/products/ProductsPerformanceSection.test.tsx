import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProductsPerformanceSection from "./ProductsPerformanceSection";

const tableProps = vi.fn();
vi.mock("./ProductsPerformanceTable", () => ({
  default: (props: Record<string, unknown>) => {
    tableProps(props);
    return <div data-testid="full-table" />;
  },
}));
vi.mock("@/components/dashboard/GlobalPeriodSelector", () => ({ default: () => <div data-testid="period" /> }));
vi.mock("@/hooks/usePeriodFilter", () => ({
  usePeriodFilter: () => ({ state: { preset: "custom", from: "2026-12-01", to: "2026-12-10", compareMode: "none" } }),
}));
vi.mock("@/hooks/useAmazonAccount", () => ({ useAmazonAccount: () => ({ selectedAccountId: null }) }));

const hookArgs = vi.fn();
let hookResult: Record<string, unknown>;
vi.mock("@/hooks/useProductPerformance", () => ({
  useProductPerformance: (args: unknown) => {
    hookArgs(args);
    return hookResult;
  },
}));

const group = { product: { id: "p1", name: "Resveratrolo", brand: null }, rows: [], aggregate: {} };

describe("ProductsPerformanceSection", () => {
  beforeEach(() => {
    tableProps.mockClear();
    hookArgs.mockClear();
    hookResult = { groups: [group], shopifyRows: [], isLoading: false, hasError: false, reload: vi.fn() };
  });

  it("shows the full table for the chosen period, over every channel and account", () => {
    render(<ProductsPerformanceSection />);

    expect(screen.getByRole("heading", { name: "Performance per prodotto" })).toBeInTheDocument();
    expect(screen.getByTestId("period")).toBeInTheDocument();
    expect(hookArgs).toHaveBeenLastCalledWith({
      range: { from: "2026-12-01", to: "2026-12-10" }, marketplace: "all", status: "all", amazonAccountId: "ALL",
    });
    expect(tableProps).toHaveBeenLastCalledWith(expect.objectContaining({
      groups: [group], groupBy: "product", dateRange: { from: "2026-12-01", to: "2026-12-10" },
    }));
  });

  it("reloads the data after a rename, a move or a VAT change", () => {
    render(<ProductsPerformanceSection />);
    const props = tableProps.mock.lastCall?.[0];
    expect(props.onRenamed).toBe(hookResult.reload);
    expect(props.onMoved).toBe(hookResult.reload);
    expect(props.onVatRateChanged).toBe(hookResult.reload);
  });

  it("shows a loader before the first data, not an empty table", () => {
    hookResult = { ...hookResult, groups: [], isLoading: true };
    render(<ProductsPerformanceSection />);
    expect(screen.getByText(/carico le performance/i)).toBeInTheDocument();
    expect(screen.queryByTestId("full-table")).not.toBeInTheDocument();
  });

  it("says when part of the data is missing, and lets you try again", async () => {
    const user = userEvent.setup();
    hookResult = { ...hookResult, hasError: true };
    render(<ProductsPerformanceSection />);

    expect(screen.getByRole("alert")).toHaveTextContent(/una parte dei dati non è arrivata/i);
    await user.click(screen.getByRole("button", { name: /riprova/i }));
    expect(hookResult.reload).toHaveBeenCalled();
  });
});
