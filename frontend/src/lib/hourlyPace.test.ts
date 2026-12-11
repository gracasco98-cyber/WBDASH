import { describe, expect, it } from "vitest";
import { buildHourlyPace, italyClock, paceInsight, previousDates, type PacePoint } from "./hourlyPace";

const fmt = (v: number) => `${v} €`;

/** One point per hour from 00:00, for an Italian date. */
function day(date: string, hourly: number[]): PacePoint[] {
  return hourly.map((revenue, h) => ({ time: `${date}T${String(h).padStart(2, "0")}:00`, revenue }));
}

const flat = (perHour: number) => Array.from({ length: 24 }, () => perHour);

describe("previousDates", () => {
  it("walks back across a month boundary", () => {
    expect(previousDates("2026-03-01", 3)).toEqual(["2026-02-28", "2026-02-27", "2026-02-26"]);
  });
});

describe("italyClock", () => {
  it("reads the Italian date, hour and minute (CET)", () => {
    expect(italyClock(new Date("2026-12-11T13:30:00Z"))).toEqual({ date: "2026-12-11", hour: 14, minute: 30 });
  });

  it("is already tomorrow in Italy at 22:15 UTC in summer", () => {
    expect(italyClock(new Date("2026-07-01T22:15:00Z"))).toEqual({ date: "2026-07-02", hour: 0, minute: 15 });
  });
});

describe("buildHourlyPace", () => {
  const clock = { date: "2026-12-11", hour: 14, minute: 30 };

  it("accumulates today up to the current hour and leaves later hours empty", () => {
    const pace = buildHourlyPace(day("2026-12-11", flat(10)), clock);
    expect(pace.hours).toHaveLength(24);
    expect(pace.hours[0].today).toBe(10);
    expect(pace.hours[14].today).toBe(150);
    expect(pace.hours[15].today).toBeNull();
    expect(pace.todaySoFar).toBe(150);
  });

  it("compares with yesterday at the same hour and minute, not the whole hour", () => {
    const pace = buildHourlyPace([...day("2026-12-11", flat(10)), ...day("2026-12-10", flat(20))], clock);
    // Yesterday by 14:30 = 14 full hours (280) + half of the 14:00 hour (10).
    expect(pace.yesterdayAtNow).toBe(290);
    expect(pace.yesterdayTotal).toBe(480);
    expect(pace.vsYesterdayPct).toBeCloseTo((150 - 290) / 290 * 100);
  });

  it("builds the band from the min and max of the previous 7 days", () => {
    const history = previousDates("2026-12-11", 7).flatMap((date, i) => day(date, flat(i + 1)));
    const pace = buildHourlyPace(history, clock);
    expect(pace.hours[23].bandMin).toBe(24);
    expect(pace.hours[23].bandMax).toBe(7 * 24);
  });

  it("places today inside, above or below the band at the current minute", () => {
    const history = previousDates("2026-12-11", 7).flatMap((date) => day(date, flat(10)));
    // At 14:00 sharp today has data through the 13:00 hour, like every past day.
    const inside = buildHourlyPace([...history, ...day("2026-12-11", flat(10).slice(0, 14))], { ...clock, minute: 0 });
    const above = buildHourlyPace([...history, ...day("2026-12-11", flat(30))], clock);
    expect(inside.band).toBe("within");
    expect(above.band).toBe("above");
    expect(buildHourlyPace(history, clock).band).toBe("below");
  });

  it("projects the close with the median share of the day done by now", () => {
    // Every past day earns 10 €/hour, so 14:30 is 145/240 of the day.
    const history = previousDates("2026-12-11", 7).flatMap((date) => day(date, flat(10)));
    const pace = buildHourlyPace([...history, ...day("2026-12-11", flat(20))], clock);
    // Today has 300 € by 14:30 (15 hours at 20 €).
    expect(pace.projectedClose).toBeCloseTo(300 / (145 / 240));
  });

  it("gives no projection while too little of a normal day has passed", () => {
    const history = previousDates("2026-12-11", 7).flatMap((date) => day(date, flat(10)));
    const pace = buildHourlyPace(history, { date: "2026-12-11", hour: 0, minute: 30 });
    expect(pace.projectedClose).toBeNull();
  });

  it("has no comparison when yesterday had no sales yet", () => {
    const pace = buildHourlyPace(day("2026-12-11", flat(10)), clock);
    expect(pace.vsYesterdayPct).toBeNull();
    expect(pace.projectedClose).toBeNull();
  });

  it("ignores date-only points from a backend without hourly granularity", () => {
    const pace = buildHourlyPace([{ time: "2026-12-11", revenue: 999 }, ...day("2026-12-11", flat(1))], clock);
    expect(pace.todaySoFar).toBe(15);
  });
});

describe("paceInsight", () => {
  const base = {
    hours: [], todaySoFar: 900, yesterdayAtNow: 1000, yesterdayTotal: 2000,
    vsYesterdayPct: -10, band: "within" as const, projectedClose: 1834,
  };

  it("says where today stands and where it is heading", () => {
    expect(paceInsight(base, fmt)).toBe(
      "Sotto ieri del 10% alla stessa ora, dentro l'intervallo normale degli ultimi 7 giorni. A questo ritmo la giornata chiude intorno a 1830 €.",
    );
  });

  it("reports a day above the usual range", () => {
    expect(paceInsight({ ...base, vsYesterdayPct: 24.6, band: "above", projectedClose: null }, fmt)).toBe(
      "Sopra ieri del 25% alla stessa ora, sopra il massimo degli ultimi 7 giorni.",
    );
  });

  it("elides the article before numbers read with a vowel: dell'1%, dell'8%, dell'11%, dell'80%", () => {
    const say = (pct: number) => paceInsight({ ...base, vsYesterdayPct: pct, band: null, projectedClose: null }, fmt);
    expect(say(1)).toBe("Sopra ieri dell'1% alla stessa ora.");
    expect(say(-8)).toBe("Sotto ieri dell'8% alla stessa ora.");
    expect(say(11.2)).toBe("Sopra ieri dell'11% alla stessa ora.");
    expect(say(18)).toBe("Sopra ieri dell'18% alla stessa ora.");
    expect(say(-83)).toBe("Sotto ieri dell'83% alla stessa ora.");
    expect(say(800)).toBe("Sopra ieri dell'800% alla stessa ora.");
    expect(say(12)).toBe("Sopra ieri del 12% alla stessa ora.");
    expect(say(100)).toBe("Sopra ieri del 100% alla stessa ora.");
    expect(say(181)).toBe("Sopra ieri del 181% alla stessa ora.");
    expect(say(1100)).toBe("Sopra ieri del 1100% alla stessa ora.");
  });

  it("falls back when yesterday had no sales at this hour", () => {
    expect(paceInsight({ ...base, vsYesterdayPct: null, band: null, projectedClose: null }, fmt)).toBe(
      "Ieri a quest'ora non c'erano ancora vendite.",
    );
  });
});
