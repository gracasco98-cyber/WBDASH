import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useHourlyPace } from "./useHourlyPace";

const shopifyMock = vi.fn();
const amazonMock = vi.fn();
vi.mock("@/lib/api", () => ({
  api: {
    timeseries: (...args: unknown[]) => shopifyMock(...args),
    amazon: { timeseries: (...args: unknown[]) => amazonMock(...args) },
  },
}));

const range = { filter: "custom", from: "2026-12-04", to: "2026-12-11", granularity: "hour" };

describe("useHourlyPace", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T13:30:00Z")); // 14:30 in Italy
    shopifyMock.mockReset().mockResolvedValue([{ time: "2026-12-11T09:00", revenue: 100, count: 1 }]);
    amazonMock.mockReset().mockResolvedValue([{ time: "2026-12-11T10:00", revenue: 50, count: 1 }]);
  });
  afterEach(() => vi.useRealTimers());

  it("loads both channels over today and the previous 7 days, by hour", async () => {
    const { result } = renderHook(() =>
      useHourlyPace({ marketplace: "all", isAmazonMp: false, amazonMpCode: null, refreshKey: 1 }),
    );
    await waitFor(() => expect(result.current.pace).not.toBeNull());
    expect(shopifyMock).toHaveBeenCalledWith(range);
    expect(amazonMock).toHaveBeenCalledWith(range);
    expect(result.current.pace?.todaySoFar).toBe(150);
    expect(result.current.clock).toEqual({ date: "2026-12-11", hour: 14, minute: 30 });
  });

  it("also returns the revenue of each hour, by day, for the Oggi and Ieri tiles", async () => {
    const { result } = renderHook(() =>
      useHourlyPace({ marketplace: "all", isAmazonMp: false, amazonMpCode: null, refreshKey: 1 }),
    );
    await waitFor(() => expect(result.current.byDate).not.toBeNull());
    const today = result.current.byDate?.get("2026-12-11");
    expect(today?.[9]).toBe(100);
    expect(today?.[10]).toBe(50);
  });

  it("loads nothing while disabled, and loads as soon as it is enabled", async () => {
    const { result, rerender } = renderHook(
      ({ isEnabled }) => useHourlyPace({ marketplace: "all", isAmazonMp: false, amazonMpCode: null, refreshKey: 1, isEnabled }),
      { initialProps: { isEnabled: false } },
    );
    expect(shopifyMock).not.toHaveBeenCalled();
    expect(amazonMock).not.toHaveBeenCalled();
    expect(result.current.pace).toBeNull();

    rerender({ isEnabled: true });
    await waitFor(() => expect(result.current.pace).not.toBeNull());
    expect(shopifyMock).toHaveBeenCalledTimes(1);
  });

  it("asks only Amazon, for its marketplace code, when an Amazon channel is selected", async () => {
    const { result } = renderHook(() =>
      useHourlyPace({ marketplace: "AMAZON_DE", isAmazonMp: true, amazonMpCode: "DE", refreshKey: 1 }),
    );
    await waitFor(() => expect(result.current.pace).not.toBeNull());
    expect(shopifyMock).not.toHaveBeenCalled();
    expect(amazonMock).toHaveBeenCalledWith({ ...range, marketplace: "DE" });
  });

  it("asks only Shopify, for that channel, when a Shopify channel is selected", async () => {
    const { result } = renderHook(() =>
      useHourlyPace({ marketplace: "REDCARE_IT", isAmazonMp: false, amazonMpCode: null, refreshKey: 1 }),
    );
    await waitFor(() => expect(result.current.pace).not.toBeNull());
    expect(shopifyMock).toHaveBeenCalledWith({ ...range, marketplace: "REDCARE_IT" });
    expect(amazonMock).not.toHaveBeenCalled();
  });

  it("reports an error instead of showing partial totals when a channel fails", async () => {
    amazonMock.mockRejectedValue(new Error("502"));
    const { result } = renderHook(() =>
      useHourlyPace({ marketplace: "all", isAmazonMp: false, amazonMpCode: null, refreshKey: 1 }),
    );
    await waitFor(() => expect(result.current.hasError).toBe(true));
    expect(result.current.pace).toBeNull();
  });
});
