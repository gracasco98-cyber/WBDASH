// lib/tileHourly.ts — hour-by-hour curves and the "same hour as yesterday"
// comparison for the Oggi and Ieri period tiles. Pure, no React.
import type { PeriodPreset } from "@/context/PeriodContext";
import { cumulative, previousDates, type HourlyPace, type PaceClock } from "./hourlyPace";

/** A small line drawn inside a period tile. */
export interface TileSparkline {
  values: number[];
  /** Drawn dashed behind `values`, on the same scale. */
  compare?: number[];
  /** Intervals on the x axis: `values` may stop before the end (today). */
  slots: number;
  /** Where the last value sits, in slots, when it is not a whole slot: "now". */
  endAt?: number;
  caption: string;
  /** Names of the solid and the dashed line, shown before the caption. */
  legend?: { values: string; compare: string };
}

export interface SameHourVariation {
  percentage: number;
  isPositive: boolean;
  note: string;
}

const HOURS = 24;
const zeros = (): number[] => new Array<number>(HOURS).fill(0);
/** Cumulative sales at each hour boundary: 25 points, from 00:00 to 24:00. */
const boundaries = (hourly: readonly number[]): number[] => [0, ...cumulative(hourly)];
const hasSales = (...series: number[][]): boolean => series.some((values) => values.some((v) => v > 0));
const hhmm = ({ hour, minute }: PaceClock): string =>
  `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

/** Oggi against ieri, and ieri against the day before, hour by hour. */
export function hourlyTileSparklines(
  byDate: ReadonlyMap<string, readonly number[]>,
  clock: PaceClock,
): { today?: TileSparkline; yesterday?: TileSparkline } {
  const [yesterday, dayBefore] = previousDates(clock.date, 2);
  const dayCurve = (date: string) => boundaries(byDate.get(date) ?? zeros());
  // Whole hours up to the current one, then today so far, placed at "now".
  const today = dayCurve(clock.date).slice(0, clock.hour + 2);
  const yesterdayCurve = dayCurve(yesterday);
  const dayBeforeCurve = dayCurve(dayBefore);

  return {
    today: hasSales(today, yesterdayCurve)
      ? {
          values: today,
          compare: yesterdayCurve,
          slots: HOURS,
          endAt: clock.hour + clock.minute / 60,
          caption: "ora per ora",
          legend: { values: "oggi", compare: "ieri" },
        }
      : undefined,
    yesterday: hasSales(yesterdayCurve, dayBeforeCurve)
      ? {
          values: yesterdayCurve,
          compare: dayBeforeCurve,
          slots: HOURS,
          caption: "ora per ora",
          legend: { values: "ieri", compare: "l’altro ieri" },
        }
      : undefined,
  };
}

/** Today so far against yesterday up to the same minute, same channels. */
export function sameHourVariation(pace: HourlyPace, clock: PaceClock): SameHourVariation | null {
  const pct = pace.vsYesterdayPct;
  if (pct === null) return null;
  return { percentage: pct, isPositive: pct >= 0, note: `Rispetto a ieri alla stessa ora, fino alle ${hhmm(clock)}` };
}

/** True when the tile is Oggi and its comparison range is exactly yesterday:
 *  a whole day against a day still in progress would read as a fake drop. */
export function comparesWithYesterday(
  preset: PeriodPreset,
  compareRange: { from: string; to: string } | null,
  yesterday: { from: string; to: string },
): boolean {
  return preset === "today" && compareRange?.from === yesterday.from && compareRange?.to === yesterday.to;
}
