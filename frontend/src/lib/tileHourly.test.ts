import { describe, it, expect } from "vitest";
import { hourlyTileSparklines, sameHourVariation, comparesWithYesterday } from "./tileHourly";
import { buildHourlyPace, hourlyByDate, type PacePoint } from "./hourlyPace";

const clock = { date: "2026-12-11", hour: 2, minute: 30 };
const day = (date: string, perHour: number[]): PacePoint[] =>
  perHour.map((revenue, h) => ({ time: `${date}T${String(h).padStart(2, "0")}:00`, revenue }));
const flat = (value: number) => new Array<number>(24).fill(value);

describe("hourlyTileSparklines", () => {
  const byDate = hourlyByDate([
    ...day("2026-12-11", [10, 20, 5]), // today: 00, 01 and 02 (in progress)
    ...day("2026-12-10", flat(10)),
    ...day("2026-12-09", flat(4)),
  ]);
  const curves = hourlyTileSparklines(byDate, clock);

  it("draws today cumulative from midnight up to now, against yesterday's whole day", () => {
    expect(curves.today?.values).toEqual([0, 10, 30, 35]);
    expect(curves.today?.endAt).toBe(2.5);
    expect(curves.today?.compare).toHaveLength(25);
    expect(curves.today?.compare?.[24]).toBe(240);
    expect(curves.today?.slots).toBe(24);
    expect(curves.today?.legend).toEqual({ values: "oggi", compare: "ieri" });
  });

  it("draws yesterday's whole day against the day before", () => {
    expect(curves.yesterday?.values[24]).toBe(240);
    expect(curves.yesterday?.compare?.[24]).toBe(96);
    expect(curves.yesterday?.endAt).toBeUndefined();
    expect(curves.yesterday?.legend).toEqual({ values: "ieri", compare: "l’altro ieri" });
  });

  it("draws nothing for a tile when neither day has sold anything", () => {
    const empty = hourlyTileSparklines(hourlyByDate(day("2026-12-09", flat(4))), clock);
    expect(empty.today).toBeUndefined();
    expect(empty.yesterday).toBeDefined(); // the day before did sell
  });
});

describe("sameHourVariation", () => {
  it("compares today so far with yesterday up to the same minute, and says so", () => {
    const pace = buildHourlyPace([...day("2026-12-11", [10, 20, 5]), ...day("2026-12-10", flat(10))], clock);
    // Yesterday by 02:30 = 10 + 10 + 5 = 25; today = 35 → +40%.
    expect(sameHourVariation(pace, clock)).toEqual({
      percentage: 40,
      isPositive: true,
      note: "Rispetto a ieri alla stessa ora, fino alle 02:30",
    });
  });

  it("shows no variation when yesterday had not sold anything by this time", () => {
    const pace = buildHourlyPace(day("2026-12-11", [10, 20, 5]), clock);
    expect(sameHourVariation(pace, clock)).toBeNull();
  });
});

describe("comparesWithYesterday", () => {
  const today = { from: "2026-12-11", to: "2026-12-11" };
  const yesterday = { from: "2026-12-10", to: "2026-12-10" };

  it("is true only when the Oggi tile is compared with exactly yesterday", () => {
    expect(comparesWithYesterday("today", yesterday, yesterday)).toBe(true);
    expect(comparesWithYesterday("today", { from: "2025-12-11", to: "2025-12-11" }, yesterday)).toBe(false);
    expect(comparesWithYesterday("today", null, yesterday)).toBe(false);
    expect(comparesWithYesterday("yesterday", today, today)).toBe(false);
  });
});
