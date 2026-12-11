import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useProductPace } from "./useProductPace";

const hourlyMock = vi.fn();
vi.mock("@/lib/api", () => ({
  api: { productWorkspace: { hourly: (...args: unknown[]) => hourlyMock(...args) } },
}));

describe("useProductPace", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T13:30:00Z")); // 14:30 in Italy
    hourlyMock.mockReset().mockResolvedValue({
      marketplace: "IT", asins: ["B0IT"], from: "2026-11-28", to: "2026-12-11",
      points: [
        { time: "2026-12-11T09:00", revenue: 30, units: 2 },
        { time: "2026-12-04T09:00", revenue: 20, units: 1 },
      ],
    });
  });
  afterEach(() => vi.useRealTimers());

  it("loads 14 days of hourly sales for the product and marketplace", async () => {
    const { result } = renderHook(() => useProductPace("p1", "IT"));
    await waitFor(() => expect(result.current.week).not.toBeNull());
    expect(hourlyMock).toHaveBeenCalledWith("p1", "IT", "2026-11-28", "2026-12-11");
    expect(result.current.pace?.todaySoFar).toBe(30);
    expect(result.current.week?.revenue).toBe(30);
    expect(result.current.week?.lastWeekRevenue).toBe(20);
    expect(result.current.hasAsin).toBe(true);
  });

  it("tells when the product has no ASIN in that marketplace", async () => {
    hourlyMock.mockResolvedValue({ marketplace: "FR", asins: [], from: "2026-11-28", to: "2026-12-11", points: [] });
    const { result } = renderHook(() => useProductPace("p1", "FR"));
    await waitFor(() => expect(result.current.hasAsin).toBe(false));
  });

  it("does not show the previous marketplace's numbers while the new one loads", async () => {
    const { result, rerender } = renderHook(({ mp }) => useProductPace("p1", mp), { initialProps: { mp: "IT" } });
    await waitFor(() => expect(result.current.week).not.toBeNull());
    hourlyMock.mockReturnValue(new Promise(() => {})); // DE never answers
    rerender({ mp: "DE" });
    expect(result.current.week).toBeNull();
    expect(result.current.pace).toBeNull();
  });

  it("reports a failed load", async () => {
    hourlyMock.mockRejectedValue(new Error("500"));
    const { result } = renderHook(() => useProductPace("p1", "IT"));
    await waitFor(() => expect(result.current.hasError).toBe(true));
  });
});
