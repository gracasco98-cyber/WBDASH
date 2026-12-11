"use client";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { buildHourlyPace, italyClock, previousDates, type HourlyPace, type PaceClock } from "@/lib/hourlyPace";
import { buildWeekComparison, type SalesPoint, type WeekComparison } from "@/lib/weekComparison";

/** Today, the 6 days before, and the same 7 days a week earlier. */
const DAYS_LOADED = 14;
/** The "now" marker moves once a minute; the data reloads every two. */
const CLOCK_TICK_MS = 60_000;
const RELOAD_MS = 120_000;

interface Loaded {
  key: string; // productId|marketplace the data belongs to
  points: SalesPoint[];
  hasAsin: boolean;
}

interface Result {
  pace: HourlyPace | null; // today vs yesterday; null until loaded
  week: WeekComparison | null; // last 7 days vs the 7 before; null until loaded
  clock: PaceClock;
  hasAsin: boolean | null; // null until known
  hasError: boolean;
}

/** Hourly Amazon sales of one product in one marketplace, for the product page. */
export function useProductPace(productId: string, marketplace: string): Result {
  const [now, setNow] = useState(() => new Date());
  const [reload, setReload] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const clock = window.setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    const data = window.setInterval(() => setReload((n) => n + 1), RELOAD_MS);
    return () => { window.clearInterval(clock); window.clearInterval(data); };
  }, []);

  const clock = italyClock(now);
  const today = clock.date;
  const key = `${productId}|${marketplace}`;

  useEffect(() => {
    let cancelled = false;
    const from = previousDates(today, DAYS_LOADED - 1)[DAYS_LOADED - 2];
    api.productWorkspace.hourly(productId, marketplace, from, today)
      .then((response) => {
        if (cancelled) return;
        setLoaded({ key, points: response.points, hasAsin: response.asins.length > 0 });
        setHasError(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error("[useProductPace] load failed:", err);
        setHasError(true);
      });
    return () => { cancelled = true; };
  }, [key, productId, marketplace, today, reload]);

  // Data of another product or marketplace must never show under this one's name.
  const current = loaded?.key === key ? loaded : null;
  const { hour, minute } = clock;
  const pace = useMemo(
    () => (current ? buildHourlyPace(current.points, { date: today, hour, minute }) : null),
    [current, today, hour, minute],
  );
  const week = useMemo(
    () => (current ? buildWeekComparison(current.points, { date: today, hour, minute }) : null),
    [current, today, hour, minute],
  );

  return { pace, week, clock, hasAsin: current ? current.hasAsin : null, hasError };
}
