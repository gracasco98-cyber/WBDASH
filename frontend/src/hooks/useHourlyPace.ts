"use client";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import {
  buildHourlyPace, italyClock, previousDates, PACE_HISTORY_DAYS,
  type HourlyPace, type PaceClock, type PacePoint,
} from "@/lib/hourlyPace";

/** The "now" marker and the projection move once a minute. */
const CLOCK_TICK_MS = 60_000;

interface Options {
  marketplace: string; // "all" or a channel key from the marketplace filter
  isAmazonMp: boolean;
  amazonMpCode: string | null; // "IT" | "DE" | ... for Amazon channels
  refreshKey: number; // changes whenever the dashboard reloads (poll or live order)
}

interface Result {
  pace: HourlyPace | null; // null until the first load
  clock: PaceClock;
  hasError: boolean; // last load failed; `pace` keeps the previous data
}

const toPoints = (rows: ReadonlyArray<{ time: string | number; revenue: string | number }>): PacePoint[] =>
  rows.map((row) => ({ time: String(row.time), revenue: Number(row.revenue) || 0 }));

/** Hourly sales of today and the previous 7 days, for the "Ritmo di oggi" chart. */
export function useHourlyPace({ marketplace, isAmazonMp, amazonMpCode, refreshKey }: Options): Result {
  const [now, setNow] = useState(() => new Date());
  const [points, setPoints] = useState<PacePoint[] | null>(null);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => window.clearInterval(id);
  }, []);

  const clock = italyClock(now);
  const today = clock.date;

  useEffect(() => {
    let cancelled = false;
    const from = previousDates(today, PACE_HISTORY_DAYS)[PACE_HISTORY_DAYS - 1];
    const range = { filter: "custom", from, to: today, granularity: "hour" };
    const wantsShopify = !isAmazonMp;
    const wantsAmazon = marketplace === "all" || isAmazonMp;

    Promise.all([
      wantsShopify ? api.timeseries(marketplace === "all" ? range : { ...range, marketplace }) : Promise.resolve([]),
      wantsAmazon
        ? api.amazon.timeseries(isAmazonMp && amazonMpCode ? { ...range, marketplace: amazonMpCode } : range)
        : Promise.resolve([]),
    ])
      .then(([shopify, amazon]) => {
        if (cancelled) return;
        setPoints([...toPoints(shopify), ...toPoints(amazon)]);
        setHasError(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        // A missing channel would understate today: show the error, keep the last good data.
        console.error("[useHourlyPace] load failed:", err);
        setHasError(true);
      });
    return () => { cancelled = true; };
  }, [today, marketplace, isAmazonMp, amazonMpCode, refreshKey]);

  const { hour, minute } = clock;
  const pace = useMemo(
    () => (points ? buildHourlyPace(points, { date: today, hour, minute }) : null),
    [points, today, hour, minute],
  );

  return { pace, clock, hasError };
}
