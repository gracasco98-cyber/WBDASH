// services/hourly-buckets.ts — group orders into Italian date-hour buckets.
// Pure function, kept out of the route so it can be tested without a database.
import { italyHourKey } from "../amazon/utils/datetime";

export interface HourlyPoint {
  time: string; // "YYYY-MM-DDTHH:00", Italian civil time
  revenue: number;
  count: number;
}

/** Sum revenue and count orders per Italian date-hour, sorted by time. */
export function groupByItalyHour(orders: ReadonlyArray<{ createdAt: Date; totalAmount: number }>): HourlyPoint[] {
  const groups = new Map<string, { revenue: number; count: number }>();
  for (const order of orders) {
    const key = italyHourKey(new Date(order.createdAt));
    const current = groups.get(key) ?? { revenue: 0, count: 0 };
    groups.set(key, { revenue: current.revenue + order.totalAmount, count: current.count + 1 });
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([time, totals]) => ({ time, ...totals }));
}
