// lib/hourlyPace.ts — "Ritmo di oggi": today's cumulative sales hour by hour,
// against yesterday and the range of the previous days. Pure, no React.

/** One hourly bucket from the timeseries APIs: time is "YYYY-MM-DDTHH:00", Italian civil time. */
export interface PacePoint {
  time: string;
  revenue: number;
}

/** "Now" in Italian civil time. */
export interface PaceClock {
  date: string; // YYYY-MM-DD
  hour: number; // 0-23
  minute: number; // 0-59
}

export interface PaceHour {
  hour: number;
  label: string; // "14:00"
  today: number | null; // cumulative; null after the current hour
  yesterday: number; // cumulative
  bandMin: number; // cumulative, lowest of the previous days
  bandMax: number; // cumulative, highest of the previous days
  todayHourly: number | null;
  yesterdayHourly: number;
}

export type PaceBand = "below" | "within" | "above";

export interface HourlyPace {
  hours: PaceHour[];
  todaySoFar: number;
  yesterdayAtNow: number;
  yesterdayTotal: number;
  vsYesterdayPct: number | null;
  band: PaceBand | null;
  projectedClose: number | null;
}

export const PACE_HISTORY_DAYS = 7;
const HOURS = 24;
/** Below this share of a normal day the projection is noise (e.g. just after midnight). */
const MIN_SHARE_FOR_PROJECTION = 0.05;
const HOURLY_KEY = /^(\d{4}-\d{2}-\d{2})T(\d{2}):00$/;

/** The current Italian date, hour and minute, whatever the browser's time zone. */
export function italyClock(now: Date): PaceClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Rome", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(now);
  const v = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { date: `${v.year}-${v.month}-${v.day}`, hour: Number(v.hour), minute: Number(v.minute) };
}

/** The `count` Italian dates before `date`, most recent first. */
export function previousDates(date: string, count: number): string[] {
  const [y, m, d] = date.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(y, m - 1, d - i - 1)).toISOString().slice(0, 10));
}

/** Revenue per hour (24 slots) for each Italian date found in the points. */
export function hourlyByDate(points: ReadonlyArray<PacePoint>): Map<string, number[]> {
  const byDate = new Map<string, number[]>();
  for (const point of points) {
    const match = HOURLY_KEY.exec(point.time);
    if (!match) continue; // date-only buckets carry no hour
    const [, date, hour] = match;
    const hours = byDate.get(date) ?? new Array<number>(HOURS).fill(0);
    hours[Number(hour)] += Number(point.revenue) || 0;
    byDate.set(date, hours);
  }
  return byDate;
}

export function cumulative(hourly: ReadonlyArray<number>): number[] {
  return hourly.reduce<number[]>((acc, v, i) => [...acc, (i ? acc[i - 1] : 0) + v], []);
}

/** Cumulative value at hour:minute, assuming sales spread evenly inside the hour. */
export function cumulativeAt(cum: ReadonlyArray<number>, hour: number, minute: number): number {
  const before = hour > 0 ? cum[hour - 1] : 0;
  return before + (cum[hour] - before) * (minute / 60);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const zeros = (): number[] => new Array<number>(HOURS).fill(0);

export function buildHourlyPace(points: ReadonlyArray<PacePoint>, clock: PaceClock): HourlyPace {
  const byDate = hourlyByDate(points);
  const todayHourly = byDate.get(clock.date) ?? zeros();
  const history = previousDates(clock.date, PACE_HISTORY_DAYS).map((date) => byDate.get(date) ?? zeros());
  const yesterdayHourly = history[0];

  const todayCum = cumulative(todayHourly);
  const historyCum = history.map(cumulative);
  const yesterdayCum = historyCum[0];

  const hours: PaceHour[] = Array.from({ length: HOURS }, (_, h) => {
    const atHour = historyCum.map((cum) => cum[h]);
    const isPast = h <= clock.hour;
    return {
      hour: h,
      label: `${String(h).padStart(2, "0")}:00`,
      today: isPast ? todayCum[h] : null,
      yesterday: yesterdayCum[h],
      bandMin: Math.min(...atHour),
      bandMax: Math.max(...atHour),
      todayHourly: isPast ? todayHourly[h] : null,
      yesterdayHourly: yesterdayHourly[h],
    };
  });

  const todaySoFar = todayCum[clock.hour];
  const yesterdayAtNow = cumulativeAt(yesterdayCum, clock.hour, clock.minute);
  const historyAtNow = historyCum.map((cum) => cumulativeAt(cum, clock.hour, clock.minute));
  const hasHistory = historyCum.some((cum) => cum[HOURS - 1] > 0);

  const band: PaceBand | null = !hasHistory
    ? null
    : todaySoFar < Math.min(...historyAtNow) ? "below"
    : todaySoFar > Math.max(...historyAtNow) ? "above"
    : "within";

  const shares = historyCum
    .filter((cum) => cum[HOURS - 1] > 0)
    .map((cum) => cumulativeAt(cum, clock.hour, clock.minute) / cum[HOURS - 1]);
  const share = shares.length ? median(shares) : 0;

  return {
    hours,
    todaySoFar,
    yesterdayAtNow,
    yesterdayTotal: yesterdayCum[HOURS - 1],
    vsYesterdayPct: yesterdayAtNow > 0 ? ((todaySoFar - yesterdayAtNow) / yesterdayAtNow) * 100 : null,
    band,
    projectedClose: share >= MIN_SHARE_FOR_PROJECTION ? todaySoFar / share : null,
  };
}

const BAND_TEXT: Record<PaceBand, string> = {
  within: "dentro l'intervallo normale degli ultimi 7 giorni",
  above: "sopra il massimo degli ultimi 7 giorni",
  below: "sotto il minimo degli ultimi 7 giorni",
};

/** One plain sentence: where today stands and where it is heading. */
/** True when the Italian reading of a whole number starts with a vowel: uno, otto, undici, ottanta... */
function readsWithVowel(n: number): boolean {
  if (n >= 1000) {
    const thousands = Math.floor(n / 1000);
    return thousands !== 1 && readsWithVowel(thousands); // "mille" vs "ottomila"
  }
  if (n >= 100) return Math.floor(n / 100) === 8; // "ottocento"; "cento", "duecento"...
  return n === 1 || n === 8 || n === 11 || n === 18 || (n >= 80 && n <= 89);
}

/** "del 12%", but "dell'1%", "dell'8%", "dell'11%". */
const delPct = (n: number) => (readsWithVowel(n) ? `dell'${n}%` : `del ${n}%`);

export function paceInsight(pace: HourlyPace, fmtEur: (v: number) => string): string {
  const { vsYesterdayPct, band, projectedClose } = pace;
  let first: string;
  if (vsYesterdayPct === null) {
    first = "Ieri a quest'ora non c'erano ancora vendite";
  } else {
    const pct = Math.round(Math.abs(vsYesterdayPct));
    first = pct === 0
      ? "In linea con ieri alla stessa ora"
      : `${vsYesterdayPct > 0 ? "Sopra" : "Sotto"} ieri ${delPct(pct)} alla stessa ora`;
    if (band) first += `, ${BAND_TEXT[band]}`;
  }
  const close = projectedClose === null
    ? ""
    : ` A questo ritmo la giornata chiude intorno a ${fmtEur(Math.round(projectedClose / 10) * 10)}.`;
  return `${first}.${close}`;
}
