import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { useProductPerformance } from "./useProductPerformance";

const amazonMock = vi.fn();
const productsMock = vi.fn();
const channelDailyMock = vi.fn();
vi.mock("@/lib/api", () => ({
  api: {
    productPerformance: { get: (...args: unknown[]) => amazonMock(...args) },
    products: (...args: unknown[]) => productsMock(...args),
    channelDaily: (...args: unknown[]) => channelDailyMock(...args),
  },
}));

const group = {
  product: { id: "p1", name: "Resveratrolo", brand: null },
  rows: [],
  aggregate: { units: 3, sales: 60 },
};
const shopifyProduct = {
  shopifyProductId: "s1", productTitle: "Kit inverno", sku: null, imageUrl: null,
  marketplace: "SITO", unitsSold: 2, grossRevenue: 40, refundedAmount: 0, netRevenue: 40,
  orderCount: 2, avgUnitPrice: 20, totalDiscount: 0, adSpend: null,
};
const range = { from: "2026-12-10", to: "2026-12-10" };
const base = { range, marketplace: "all", status: "all", amazonAccountId: "ALL" };

describe("useProductPerformance", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    amazonMock.mockReset().mockResolvedValue({ groups: [group] });
    productsMock.mockReset().mockResolvedValue({ products: [shopifyProduct] });
    channelDailyMock.mockReset().mockResolvedValue({ totals: {} });
  });

  it("loads Amazon products and the other channels for the given days", async () => {
    const { result } = renderHook(() => useProductPerformance(base));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(amazonMock).toHaveBeenCalledWith({ marketplace: "all", from: "2026-12-10", to: "2026-12-10", amazonAccountId: "ALL" });
    const shopifyParams = { filter: "custom", status: "all", from: "2026-12-10", to: "2026-12-10" };
    expect(productsMock).toHaveBeenCalledWith(shopifyParams);
    expect(channelDailyMock).toHaveBeenCalledWith(shopifyParams);
    expect(result.current.groups).toEqual([group]);
    expect(result.current.shopifyRows.map((r) => r.label)).toEqual(["Sito"]);
    expect(result.current.hasError).toBe(false);
  });

  it("asks only Amazon, for that country, when an Amazon channel is chosen", async () => {
    const { result } = renderHook(() => useProductPerformance({ ...base, marketplace: "AMAZON_DE" }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(amazonMock).toHaveBeenCalledWith(expect.objectContaining({ marketplace: "DE" }));
    expect(productsMock).not.toHaveBeenCalled();
    expect(result.current.shopifyRows).toEqual([]);
  });

  it("passes another channel on to the other-channels request only", async () => {
    const { result } = renderHook(() => useProductPerformance({ ...base, marketplace: "REDCARE_IT" }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(amazonMock).toHaveBeenCalledWith(expect.objectContaining({ marketplace: "all" }));
    expect(productsMock).toHaveBeenCalledWith(expect.objectContaining({ marketplace: "REDCARE_IT" }));
  });

  it("loads nothing when there is no period, e.g. no comparison for today", async () => {
    const { result } = renderHook(() => useProductPerformance({ ...base, range: null }));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.groups).toEqual([]);
    expect(amazonMock).not.toHaveBeenCalled();
  });

  it("keeps what one side loaded when the other fails, and says so", async () => {
    amazonMock.mockRejectedValue(new Error("down"));
    const { result } = renderHook(() => useProductPerformance(base));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.hasError).toBe(true);
    expect(result.current.shopifyRows).toHaveLength(1);
    expect(console.error).toHaveBeenCalled();
  });

  it("treats an error thrown before a request leaves as a failed side, not a crash", async () => {
    channelDailyMock.mockImplementation(() => { throw new TypeError("not a function"); });
    const { result } = renderHook(() => useProductPerformance(base));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.hasError).toBe(true);
    expect(result.current.groups).toEqual([group]);
  });

  it("loads again on reload and when the refresh key changes", async () => {
    const { result, rerender } = renderHook((props) => useProductPerformance(props), {
      initialProps: { ...base, refreshKey: 1 },
    });
    await waitFor(() => expect(amazonMock).toHaveBeenCalledTimes(1));

    act(() => result.current.reload());
    await waitFor(() => expect(amazonMock).toHaveBeenCalledTimes(2));

    rerender({ ...base, refreshKey: 2 });
    await waitFor(() => expect(amazonMock).toHaveBeenCalledTimes(3));
  });

  it("ignores an answer that arrives after the period changed", async () => {
    let answerOld: (value: unknown) => void = () => {};
    amazonMock.mockImplementationOnce(() => new Promise((resolve) => { answerOld = resolve; }));
    const { result, rerender } = renderHook((props) => useProductPerformance(props), { initialProps: base });

    rerender({ ...base, range: { from: "2026-12-09", to: "2026-12-09" } });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => answerOld({ groups: [{ ...group, product: { id: "old", name: "Vecchio", brand: null } }] }));

    expect(result.current.groups).toEqual([group]);
  });
});
