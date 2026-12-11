// lib/weekComparison.ts — "settimana contro settimana scorsa" for one product:
// the last 7 days (today included) against the same weekdays a week earlier.
import { cumulative, cumulativeAt, hourlyByDate, previousDates, type PaceClock } from "./hourlyPace";

/** One hourly bucket: time is "YYYY-MM-DDTHH:00", Italian civil time. */
export interface SalesPoint {
  time: string;
  revenue: number;
  units: number;
}

export interface WeekDay {
  date: string;
  lastWeekDate: string; // same weekday, 7 days earlier
  label: string; // "sab 5", or "oggi"
  isToday: boolean; // still in progress
  revenue: number;
  lastWeekRevenue: number;
  units: number;
  lastWeekUnits: number;
}

export interface WeekComparison {
  days: WeekDay[]; // oldest first, ending today
  /** Totals at the same point in time: last week's final day counts only up to now. */
  revenue: number;
  lastWeekRevenue: number;
  units: number;
  lastWeekUnits: number;
  revenuePct: number | null;
  unitsPct: number | null;
}

const WEEK_DAYS = 7;
const DAY_LABEL = new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "numeric", timeZone: "UTC" });

function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return DAY_LABEL.format(new Date(Date.UTC(y, m - 1, d)));
}

const pct = (current: number, previous: number): number | null =>
  previous > 0 ? ((current - previous) / previous) * 100 : null;

const sum = (values: ReadonlyArray<number>): number => values.reduce((a, b) => a + b, 0);

export function buildWeekComparison(points: ReadonlyArray<SalesPoint>, clock: PaceClock): WeekComparison {
  const revenueByDate = hourlyByDate(points);
  const unitsByDate = hourlyByDate(points.map((p) => ({ time: p.time, revenue: p.units })));
  const dayTotal = (byDate: Map<string, number[]>, date: string) => sum(byDate.get(date) ?? []);
  /** A day's value up to the current hour and minute (sales spread evenly inside the hour). */
  const untilNow = (byDate: Map<string, number[]>, date: string) => {
    const hourly = byDate.get(date);
    return hourly ? cumulativeAt(cumulative(hourly), clock.hour, clock.minute) : 0;
  };

  const dates = [...previousDates(clock.date, WEEK_DAYS - 1)].reverse().concat(clock.date);
  const days: WeekDay[] = dates.map((date) => {
    const lastWeekDate = previousDates(date, WEEK_DAYS)[WEEK_DAYS - 1];
    const isToday = date === clock.date;
    return {
      date, lastWeekDate, isToday,
      label: isToday ? "oggi" : dayLabel(date),
      revenue: dayTotal(revenueByDate, date),
      lastWeekRevenue: dayTotal(revenueByDate, lastWeekDate),
      units: dayTotal(unitsByDate, date),
      lastWeekUnits: dayTotal(unitsByDate, lastWeekDate),
    };
  });

  const lastWeekToday = days[WEEK_DAYS - 1].lastWeekDate;
  const fullDays = days.slice(0, WEEK_DAYS - 1);
  const revenue = sum(days.map((d) => d.revenue));
  const units = sum(days.map((d) => d.units));
  const lastWeekRevenue = sum(fullDays.map((d) => d.lastWeekRevenue)) + untilNow(revenueByDate, lastWeekToday);
  const lastWeekUnits = sum(fullDays.map((d) => d.lastWeekUnits)) + untilNow(unitsByDate, lastWeekToday);

  return {
    days, revenue, lastWeekRevenue, units, lastWeekUnits,
    revenuePct: pct(revenue, lastWeekRevenue),
    unitsPct: pct(units, lastWeekUnits),
  };
}

/** One plain sentence on the week against the week before. */
export function weekInsight(week: WeekComparison, fmtEur: (v: number) => string): string {
  const head = `Ultimi 7 giorni ${fmtEur(Math.round(week.revenue))}`;
  if (week.revenuePct === null) return `${head}. La settimana prima non ci sono vendite da confrontare.`;
  const rounded = Math.round(week.revenuePct);
  const change = rounded === 0 ? "in linea" : `${rounded > 0 ? "+" : "−"}${Math.abs(rounded)}%`;
  return `${head}: ${change} rispetto alla settimana prima alla stessa ora (${fmtEur(Math.round(week.lastWeekRevenue))}). `
    + `Unità ${Math.round(week.units)} contro ${Math.round(week.lastWeekUnits)}.`;
}
