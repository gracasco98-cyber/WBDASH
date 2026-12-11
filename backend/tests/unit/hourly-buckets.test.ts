import { describe, it, expect } from "vitest";
import { groupByItalyHour } from "../../src/services/hourly-buckets";

describe("groupByItalyHour", () => {
  it("sums revenue and counts orders per Italian date-hour, sorted by time", () => {
    const points = groupByItalyHour([
      { createdAt: new Date("2026-12-11T09:40:00Z"), totalAmount: 30 },
      { createdAt: new Date("2026-12-10T22:10:00Z"), totalAmount: 12.5 },
      { createdAt: new Date("2026-12-11T09:05:00Z"), totalAmount: 20 },
    ]);
    expect(points).toEqual([
      { time: "2026-12-10T23:00", revenue: 12.5, count: 1 },
      { time: "2026-12-11T10:00", revenue: 50, count: 2 },
    ]);
  });

  it("keeps days apart when the same hour repeats across a multi-day range", () => {
    const points = groupByItalyHour([
      { createdAt: new Date("2026-12-09T13:00:00Z"), totalAmount: 10 },
      { createdAt: new Date("2026-12-10T13:00:00Z"), totalAmount: 15 },
    ]);
    expect(points.map((p) => p.time)).toEqual(["2026-12-09T14:00", "2026-12-10T14:00"]);
  });

  it("returns an empty list for no orders", () => {
    expect(groupByItalyHour([])).toEqual([]);
  });
});
