import { describe, expect, it } from "vitest";
import { buildWeekComparison, weekInsight, type SalesPoint } from "./weekComparison";
import { previousDates } from "./hourlyPace";

const fmt = (v: number) => `${v} €`;
const clock = { date: "2026-12-11", hour: 14, minute: 30 }; // Friday

/** Every hour of a date with the same revenue and units. */
function day(date: string, revenue: number, units = 1, hours = 24): SalesPoint[] {
  return Array.from({ length: hours }, (_, h) => ({ time: `${date}T${String(h).padStart(2, "0")}:00`, revenue, units }));
}

describe("buildWeekComparison", () => {
  it("lists the last 7 days, oldest first, each paired with the same weekday a week before", () => {
    const week = buildWeekComparison([], clock);
    expect(week.days.map((d) => d.date)).toEqual([...previousDates(clock.date, 6)].reverse().concat(clock.date));
    expect(week.days[0]).toMatchObject({ date: "2026-12-05", lastWeekDate: "2026-11-28", label: "sab 5", isToday: false });
    expect(week.days[6]).toMatchObject({ date: "2026-12-11", lastWeekDate: "2026-12-04", label: "oggi", isToday: true });
  });

  it("sums each day's revenue and units for both weeks", () => {
    const week = buildWeekComparison([...day("2026-12-09", 10, 2), ...day("2026-12-02", 5, 1)], clock);
    const wednesday = week.days.find((d) => d.date === "2026-12-09");
    expect(wednesday).toMatchObject({ revenue: 240, units: 48, lastWeekRevenue: 120, lastWeekUnits: 24 });
  });

  it("compares the totals at the same point in time: last week's last day stops at now", () => {
    const thisWeek = previousDates(clock.date, 6).flatMap((d) => day(d, 10)).concat(day(clock.date, 10, 1, 15));
    const lastWeek = previousDates(clock.date, 13).slice(6).flatMap((d) => day(d, 10));
    const week = buildWeekComparison([...thisWeek, ...lastWeek], clock);
    // Six full days + today through 14:xx (15 hours) against six full days + last Friday until 14:30.
    expect(week.revenue).toBe(6 * 240 + 150);
    expect(week.lastWeekRevenue).toBe(6 * 240 + 145);
    expect(week.revenuePct).toBeCloseTo(((6 * 240 + 150) / (6 * 240 + 145) - 1) * 100);
  });

  it("has no percentage when last week sold nothing", () => {
    const week = buildWeekComparison(day("2026-12-10", 10), clock);
    expect(week.revenuePct).toBeNull();
    expect(week.unitsPct).toBeNull();
  });
});

describe("weekInsight", () => {
  const base = { days: [], revenue: 2340, lastWeekRevenue: 2010, units: 61, lastWeekUnits: 55, revenuePct: 16.4, unitsPct: 10.9 };

  it("compares the totals at the same hour", () => {
    expect(weekInsight(base, fmt)).toBe("Ultimi 7 giorni 2340 €: +16% rispetto alla settimana prima alla stessa ora (2010 €). Unità 61 contro 55.");
  });

  it("reports a drop with a minus sign", () => {
    expect(weekInsight({ ...base, revenuePct: -8.2 }, fmt)).toContain(": −8% rispetto");
  });

  it("says when there is nothing to compare", () => {
    expect(weekInsight({ ...base, lastWeekRevenue: 0, revenuePct: null }, fmt)).toBe(
      "Ultimi 7 giorni 2340 €. La settimana prima non ci sono vendite da confrontare.",
    );
  });
});
