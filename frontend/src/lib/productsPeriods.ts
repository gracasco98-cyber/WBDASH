import type { CompareMode, PeriodPreset } from "@/context/PeriodContext";
import { formatDateToIso } from "@/lib/periodUtils";

export interface DayRange {
  from: string;
  to: string;
}

const MS_PER_DAY = 86_400_000;

/** "YYYY-MM-DD" as a local date, at noon so no time zone shift moves the day. */
const parseDay = (value: string) => new Date(`${value}T12:00:00`);
const addDays = (value: string, days: number) =>
  formatDateToIso(new Date(parseDay(value).getTime() + days * MS_PER_DAY));
const lastDayOfMonth = (year: number, monthIndex0: number) => new Date(year, monthIndex0 + 1, 0);

function previousSameLength({ from, to }: DayRange): DayRange {
  const days = Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / MS_PER_DAY) + 1;
  return { from: addDays(from, -days), to: addDays(from, -1) };
}

function sameDaysLastMonth({ to }: DayRange): DayRange {
  const end = parseDay(to);
  const monthEnd = lastDayOfMonth(end.getFullYear(), end.getMonth() - 1);
  const day = Math.min(end.getDate(), monthEnd.getDate());
  return {
    from: formatDateToIso(new Date(monthEnd.getFullYear(), monthEnd.getMonth(), 1)),
    to: formatDateToIso(new Date(monthEnd.getFullYear(), monthEnd.getMonth(), day)),
  };
}

function monthBefore({ from }: DayRange): DayRange {
  const start = parseDay(from);
  const monthEnd = lastDayOfMonth(start.getFullYear(), start.getMonth() - 1);
  return {
    from: formatDateToIso(new Date(monthEnd.getFullYear(), monthEnd.getMonth(), 1)),
    to: formatDateToIso(monthEnd),
  };
}

function lastYear({ from, to }: DayRange): DayRange {
  const shift = (value: string) => {
    const d = parseDay(value);
    return formatDateToIso(new Date(d.getFullYear() - 1, d.getMonth(), d.getDate()));
  };
  return { from: shift(from), to: shift(to) };
}

/** The days each row of the home products table is compared with. Today has
 *  none: products are counted by whole days, and a day in progress against a
 *  whole yesterday would read as a drop every morning. */
export function productsComparePeriod(
  preset: PeriodPreset,
  range: DayRange,
  compareMode: CompareMode,
): DayRange | null {
  if (preset === "today") return null;
  if (compareMode === "same_period_last_year") return lastYear(range);
  if (preset === "month_to_date") return sameDaysLastMonth(range);
  if (preset === "last_month") return monthBefore(range);
  return previousSameLength(range);
}

const PERIOD_NAME: Record<PeriodPreset, string> = {
  today: "Oggi",
  yesterday: "Ieri",
  last7: "7 giorni",
  last14: "14 giorni",
  last30: "30 giorni",
  month_to_date: "Mese in corso",
  last_month: "Mese scorso",
  custom: "Periodo",
};

/** "giovedì 10 dicembre", "5 – 11 dicembre", "28 novembre – 11 dicembre",
 *  "novembre": the year only when it isn't the current one. */
function daysLabel({ from, to }: DayRange): string {
  const start = parseDay(from);
  const end = parseDay(to);
  const thisYear = new Date().getFullYear();
  const withYear = start.getFullYear() !== thisYear || end.getFullYear() !== thisYear;
  const year = (d: Date) => (withYear ? ` ${d.getFullYear()}` : "");
  const month = (d: Date) => d.toLocaleDateString("it-IT", { month: "long" });

  if (from === to) {
    return `${start.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })}${year(start)}`;
  }
  const isWholeMonth =
    start.getDate() === 1 &&
    start.getMonth() === end.getMonth() &&
    start.getFullYear() === end.getFullYear() &&
    end.getDate() === lastDayOfMonth(end.getFullYear(), end.getMonth()).getDate();
  if (isWholeMonth) return `${month(start)}${year(start)}`;
  if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    return `${start.getDate()} – ${end.getDate()} ${month(end)}${year(end)}`;
  }
  return `${start.getDate()} ${month(start)}${year(start)} – ${end.getDate()} ${month(end)}${year(end)}`;
}

/** The table's title: "Ieri · giovedì 10 dicembre". */
export function productsPeriodTitle(preset: PeriodPreset, range: DayRange): string {
  return `${PERIOD_NAME[preset]} · ${daysLabel(range)}`;
}

/** The line under the title: what the small figure under each value is. */
export function productsCompareNote(compareRange: DayRange | null): string {
  const open = "clicca una riga per aprirla";
  if (!compareRange) {
    return `Giornata in corso: per prodotto il confronto si fa a giorni interi, da Ieri in poi · ${open}`;
  }
  return `Sotto ogni valore: il dato di ${daysLabel(compareRange)} e la variazione · ${open}`;
}
