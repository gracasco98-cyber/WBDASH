import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { productsComparePeriod, productsPeriodTitle, productsCompareNote } from "./productsPeriods";

const day = (d: string) => ({ from: d, to: d });

// "Now" decides whether a label needs the year.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 11, 16, 0));
});
afterEach(() => vi.useRealTimers());

describe("productsComparePeriod", () => {
  it("has no comparison for today: products are counted by whole days", () => {
    expect(productsComparePeriod("today", day("2026-12-11"), "none")).toBeNull();
    expect(productsComparePeriod("today", day("2026-12-11"), "same_period_last_year")).toBeNull();
  });

  it("compares yesterday with the day before, like the Ieri tile", () => {
    expect(productsComparePeriod("yesterday", day("2026-12-10"), "none")).toEqual(day("2026-12-09"));
  });

  it("compares 7, 14 and 30 days with the same number of days just before", () => {
    expect(productsComparePeriod("last7", { from: "2026-12-05", to: "2026-12-11" }, "none"))
      .toEqual({ from: "2026-11-28", to: "2026-12-04" });
    expect(productsComparePeriod("last30", { from: "2026-11-12", to: "2026-12-11" }, "previous_period"))
      .toEqual({ from: "2026-10-13", to: "2026-11-11" });
  });

  it("compares the month so far with the same days of last month", () => {
    expect(productsComparePeriod("month_to_date", { from: "2026-12-01", to: "2026-12-11" }, "none"))
      .toEqual({ from: "2026-11-01", to: "2026-11-11" });
  });

  it("stops at the end of a shorter month instead of spilling into the next", () => {
    expect(productsComparePeriod("month_to_date", { from: "2027-03-01", to: "2027-03-31" }, "none"))
      .toEqual({ from: "2027-02-01", to: "2027-02-28" });
  });

  it("compares last month with the whole month before it", () => {
    expect(productsComparePeriod("last_month", { from: "2026-11-01", to: "2026-11-30" }, "none"))
      .toEqual({ from: "2026-10-01", to: "2026-10-31" });
  });

  it("follows the dashboard's choice of the same period last year", () => {
    expect(productsComparePeriod("last7", { from: "2026-12-05", to: "2026-12-11" }, "same_period_last_year"))
      .toEqual({ from: "2025-12-05", to: "2025-12-11" });
  });

  it("compares a custom range with the same number of days before it", () => {
    expect(productsComparePeriod("custom", { from: "2026-12-01", to: "2026-12-10" }, "none"))
      .toEqual({ from: "2026-11-21", to: "2026-11-30" });
  });
});

describe("productsPeriodTitle", () => {
  it("names the period and its days, as in the approved mockup", () => {
    expect(productsPeriodTitle("today", day("2026-12-11"))).toBe("Oggi · venerdì 11 dicembre");
    expect(productsPeriodTitle("yesterday", day("2026-12-10"))).toBe("Ieri · giovedì 10 dicembre");
    expect(productsPeriodTitle("last7", { from: "2026-12-05", to: "2026-12-11" })).toBe("7 giorni · 5 – 11 dicembre");
    expect(productsPeriodTitle("last14", { from: "2026-11-28", to: "2026-12-11" })).toBe("14 giorni · 28 novembre – 11 dicembre");
    expect(productsPeriodTitle("month_to_date", { from: "2026-12-01", to: "2026-12-11" })).toBe("Mese in corso · 1 – 11 dicembre");
    expect(productsPeriodTitle("last_month", { from: "2026-11-01", to: "2026-11-30" })).toBe("Mese scorso · novembre");
    expect(productsPeriodTitle("custom", { from: "2026-12-01", to: "2026-12-10" })).toBe("Periodo · 1 – 10 dicembre");
  });

  it("adds the year when the period is not in the current one", () => {
    expect(productsPeriodTitle("custom", { from: "2025-12-28", to: "2026-01-03" }))
      .toBe("Periodo · 28 dicembre 2025 – 3 gennaio 2026");
  });
});

describe("productsCompareNote", () => {
  it("says what the small figure under each value is", () => {
    expect(productsCompareNote(day("2026-12-09")))
      .toBe("Sotto ogni valore: il dato di mercoledì 9 dicembre e la variazione · clicca una riga per aprirla");
    expect(productsCompareNote({ from: "2026-10-01", to: "2026-10-31" }))
      .toBe("Sotto ogni valore: il dato di ottobre e la variazione · clicca una riga per aprirla");
  });

  it("explains why today has no comparison", () => {
    expect(productsCompareNote(null))
      .toBe("Giornata in corso: per prodotto il confronto si fa a giorni interi, da Ieri in poi · clicca una riga per aprirla");
  });
});
