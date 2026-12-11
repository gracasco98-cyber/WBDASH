import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProductSalesPace from "./ProductSalesPace";
import { buildHourlyPace, previousDates } from "@/lib/hourlyPace";
import { buildWeekComparison, type SalesPoint } from "@/lib/weekComparison";

// jsdom has no ResizeObserver; Recharts' ResponsiveContainer constructs one on mount.
if (typeof globalThis.ResizeObserver === "undefined") {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}

const clock = { date: "2026-12-11", hour: 14, minute: 30 };
const day = (date: string, revenue: number): SalesPoint[] =>
  Array.from({ length: 24 }, (_, h) => ({ time: `${date}T${String(h).padStart(2, "0")}:00`, revenue, units: 1 }));
const points = [...previousDates(clock.date, 13).flatMap((d, i) => day(d, i < 6 ? 12 : 10)), ...day(clock.date, 12)];

const hookMock = vi.fn();
vi.mock("@/hooks/useProductPace", () => ({ useProductPace: (...args: unknown[]) => hookMock(...args) }));

describe("ProductSalesPace", () => {
  beforeEach(() => hookMock.mockReset().mockReturnValue({
    pace: buildHourlyPace(points, clock), week: buildWeekComparison(points, clock), clock, hasAsin: true, hasError: false,
  }));

  it("asks for the product's sales in the selected marketplace", () => {
    render(<ProductSalesPace productId="p1" marketplace="DE" />);
    expect(hookMock).toHaveBeenCalledWith("p1", "DE");
  });

  it("shows today vs yesterday and the week vs the week before, both named after the marketplace", () => {
    render(<ProductSalesPace productId="p1" marketplace="IT" />);
    expect(screen.getByRole("heading", { name: "Oggi contro ieri · Amazon IT" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Settimana contro la scorsa · Amazon IT" })).toBeInTheDocument();
    expect(screen.getByText(/rispetto alla settimana prima alla stessa ora/)).toBeInTheDocument();
  });

  it("lists the 7 days in a table, today marked as in progress", async () => {
    const user = userEvent.setup();
    render(<ProductSalesPace productId="p1" marketplace="IT" />);
    const week = screen.getByRole("region", { name: /Settimana contro la scorsa/ });
    await user.click(within(week).getByRole("tab", { name: "Tabella" }));
    expect(within(week).getAllByRole("row")).toHaveLength(1 + 7);
    expect(within(week).getByRole("cell", { name: "oggi · in corso" })).toBeInTheDocument();
  });

  it("explains why there is nothing to show without an ASIN in that marketplace", () => {
    hookMock.mockReturnValue({ pace: null, week: null, clock, hasAsin: false, hasError: false });
    render(<ProductSalesPace productId="p1" marketplace="FR" />);
    expect(screen.getByText(/Nessun ASIN collegato per Amazon FR/)).toBeInTheDocument();
  });
});
