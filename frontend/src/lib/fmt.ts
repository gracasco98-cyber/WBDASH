/**
 * fmt.ts — Canonical number/currency formatters for the entire dashboard.
 *
 * Convention IT locale:
 *   - Separatore migliaia : punto  (1.234)
 *   - Separatore decimali : virgola (1.234,56)
 *   - Valuta              : €1.234,56
 */

/**
 * Italian CLDR data groups thousands only from five digits up ("3328" but
 * "13.328"). Every formatter forces grouping so 4-digit amounts read the same.
 */
const GROUP_ALWAYS = { useGrouping: "always" } as const satisfies Intl.NumberFormatOptions;

/** Euro con 2 decimali fissi: €1.234,56 */
export const fmtEur = (v: number, dec = 2): string =>
  new Intl.NumberFormat("it-IT", {
    ...GROUP_ALWAYS,
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  }).format(v ?? 0);

/** Numero intero con separatore migliaia: 1.234 */
export const fmtNum = (v: number): string =>
  new Intl.NumberFormat("it-IT", GROUP_ALWAYS).format(v ?? 0);

/** Percentuale con 1 decimale: 12,3% */
export const fmtPct = (v: number | null | undefined, dec = 1): string =>
  v == null
    ? "—"
    : new Intl.NumberFormat("it-IT", {
        ...GROUP_ALWAYS,
        minimumFractionDigits: dec,
        maximumFractionDigits: dec,
      }).format(v) + "%";

/**
 * Compatto per assi grafici:
 *   >= 1000 → €1,2k
 *   < 1000  → €234,56
 */
export const fmtEurCompact = (v: number): string => {
  if (Math.abs(v) >= 1000)
    return (
      "€" +
      new Intl.NumberFormat("it-IT", {
        ...GROUP_ALWAYS,
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }).format(v / 1000) +
      "k"
    );
  return new Intl.NumberFormat("it-IT", {
    ...GROUP_ALWAYS,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(v);
};
