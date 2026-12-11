"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import CalcExplainPopover from "./CalcExplainPopover";
import { fmtEurNoWrap } from "./MetricRow";
import type { Explain } from "@/lib/periodTileExplain";

export type TileVariation = { percentage: number; isPositive: boolean } | null;

/** A figure row of the tile. `value: null` means the channel has no such
 *  figure (e.g. no Redcare shipping on an Amazon-only view): the row is hidden
 *  once data has arrived, and shows "—" while loading. */
export type TileRow = { label: string; value: number | null };

/** Everything one period tile shows, already computed by PeriodTiles. */
export interface PeriodTileView {
  label: string;
  dateLabel: string;
  active: boolean;
  /** False until the first fetch answers: every figure shows "—". */
  hasAny: boolean;
  /** True once every source of the tile (Amazon and, when shown, Shopify/
   *  Redcare) has answered: only later changes are highlighted as live. */
  isSettled: boolean;
  sales: number;
  units: number;
  refundCount: number;
  netProfit: number;
  costs: number;
  adSpend: number;
  feeRows: TileRow[];
  redcareShipping: number | null;
  vatLabel: string;
  vat: number;
  payout: number | null;
  salesVariation: TileVariation;
  profitVariation: TileVariation;
  realAcos: number | null | undefined;
  sparkline?: number[];
  incassoExplain: Explain;
  marginExplain: Explain;
}

interface Props {
  view: PeriodTileView;
  /** Position in the row: staggers the entrance animation. */
  index: number;
  adspay?: ReactNode;
  onSelect: () => void;
  onOpenDetail: () => void;
}

const FLASH_MS = 900;
const STAGGER_MS = 60;
// The period comparisons are fetched for Amazon only (see PeriodTiles), while
// Incasso and Margine add Redcare/Shopify: say so where the badge is.
const VARIATION_NOTE = "Variazione sul periodo di confronto, calcolata sulle sole vendite Amazon";

const pct1 = (n: number) =>
  Math.abs(n).toLocaleString("it-IT", { useGrouping: "always", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const int = (n: number) => n.toLocaleString("it-IT", { useGrouping: "always" });

/** True for a moment after `value` changes, so a live update is noticed.
 *  The first figures to arrive (from null) do not flash. */
function useFlashOnChange(value: number | null): boolean {
  const previous = useRef(value);
  const [isFlashing, setIsFlashing] = useState(false);
  useEffect(() => {
    const before = previous.current;
    previous.current = value;
    if (before === null || value === null || before === value) return;
    setIsFlashing(true);
    const timer = window.setTimeout(() => setIsFlashing(false), FLASH_MS);
    // A newer change restarts the flash; going back to null ends it.
    return () => {
      window.clearTimeout(timer);
      setIsFlashing(false);
    };
  }, [value]);
  return isFlashing;
}

function VariationPill({ variation }: { variation: TileVariation }) {
  if (!variation) return null;
  const up = variation.isPositive;
  return (
    <span
      title={VARIATION_NOTE}
      className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
        up ? "bg-emerald-500/15 text-emerald-600" : "bg-red-500/15 text-red-600"
      }`}
    >
      <span aria-hidden>{up ? "↑" : "↓"}</span>
      {`${up ? "+" : "−"}${pct1(variation.percentage)}%`}
    </span>
  );
}

function AcosStatusDot({ realAcos }: { realAcos: number | null | undefined }) {
  if (realAcos == null || !Number.isFinite(realAcos)) return null;
  const isHealthy = realAcos < 0.1;
  const label = `Amazon Real ACOS ${pct1(realAcos * 100)}%: ${isHealthy ? "sotto il 10%" : "almeno il 10%"}`;
  return (
    <span
      role="status"
      aria-label={label}
      title={label}
      className={`ml-auto h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-bg-card ${
        isHealthy ? "bg-emerald-500" : "bg-red-500"
      }`}
    />
  );
}

/** Daily Amazon revenue across the tile's range: a line over a soft area. */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 100;
  const h = 32;
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const line = values
    .map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - min) / range) * (h - 4)}`)
    .join(" ");
  return (
    <svg
      data-sparkline
      aria-hidden
      width="100%"
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="block text-accent-blue"
    >
      <polygon points={`0,${h} ${line} ${w},${h}`} fill="currentColor" opacity={0.12} />
      <polyline
        points={line}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function FigureRow({ label, value, isStrong, isDivided }: { label: string; value: string; isStrong?: boolean; isDivided?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-2 ${isDivided ? "mt-1 border-t border-bg-border pt-1.5" : ""}`}>
      <span className="min-w-0 leading-snug text-zinc-500">{label}</span>
      <span className={`whitespace-nowrap tabular-nums ${isStrong ? "font-semibold text-zinc-200" : "text-zinc-300"}`}>{value}</span>
    </div>
  );
}

export default function PeriodTileCard({ view, index, adspay, onSelect, onOpenDetail }: Props) {
  const { hasAny } = view;
  const money = (n: number) => (hasAny ? fmtEurNoWrap(n) : "—");
  const isSalesFlashing = useFlashOnChange(view.isSettled ? view.sales : null);
  const isProfitFlashing = useFlashOnChange(view.isSettled ? view.netProfit : null);
  const hasSparkline = (view.sparkline?.length ?? 0) > 1;
  const isShown = (row: TileRow) => row.value !== null || !hasAny;
  const rowValue = (row: TileRow) => (row.value === null ? "—" : money(row.value));
  const costRows = [...view.feeRows, { label: "Spedizioni Redcare", value: view.redcareShipping }].filter(isShown);
  const payoutRow: TileRow = { label: "Payout Amazon", value: view.payout };
  const marginShare = hasAny && view.sales > 0 && view.netProfit >= 0 ? (view.netProfit / view.sales) * 100 : null;
  const unitsLine = `${int(view.units)} unità · ${int(view.refundCount)} ${view.refundCount === 1 ? "reso" : "resi"}`;

  const openDetail = (event: MouseEvent | KeyboardEvent) => {
    event.stopPropagation();
    onOpenDetail();
  };

  return (
    <button
      type="button"
      aria-label={view.label}
      aria-pressed={view.active}
      onClick={onSelect}
      style={{ animationDelay: `${index * STAGGER_MS}ms`, animationFillMode: "backwards" }}
      className={`group flex w-[84%] shrink-0 snap-center flex-col gap-3 rounded-2xl border bg-bg-card p-3.5 text-left shadow-sm transition-[border-color,box-shadow,transform] duration-200 [container-type:inline-size] hover:shadow-md motion-safe:animate-slide-in motion-safe:hover:-translate-y-0.5 sm:w-auto sm:min-w-0 sm:shrink ${
        view.active ? "border-accent-primary ring-[3px] ring-accent-primary/15" : "border-bg-border"
      }`}
    >
      <div>
        <div className="flex items-center gap-2">
          <span className="text-[15px] font-bold text-zinc-100">{view.label}</span>
          <AcosStatusDot realAcos={view.realAcos} />
        </div>
        <div className="mt-0.5 whitespace-nowrap text-xs text-zinc-500">{view.dateLabel}</div>
      </div>

      <CalcExplainPopover explain={view.incassoExplain}>
        <div className={`-mx-1 rounded-lg px-1 py-0.5 transition-colors duration-700 ${isSalesFlashing ? "bg-accent-primary/10" : ""}`}>
          <div className="text-xs font-medium text-zinc-500">Incasso (IVA incl.)</div>
          <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="whitespace-nowrap text-[length:clamp(18px,10cqw,26px)] font-bold leading-tight tracking-tight tabular-nums text-zinc-100">
              {money(view.sales)}
            </span>
            <VariationPill variation={view.salesVariation} />
          </div>
          <div className="mt-0.5 text-[11.5px] text-zinc-500">{hasAny ? unitsLine : "—"}</div>
          {hasSparkline ? (
            <div className="mt-2 h-[50px]">
              <Sparkline values={view.sparkline!} />
              <div className="mt-0.5 text-[10.5px] text-zinc-500">Amazon, giorno per giorno</div>
            </div>
          ) : (
            // Side by side, keep the sparkline's room in every tile: Margine
            // then sits at the same height across the row, and nothing jumps
            // when the sparkline arrives.
            <div aria-hidden className="mt-2 hidden h-[50px] sm:block" />
          )}
        </div>
      </CalcExplainPopover>

      <CalcExplainPopover explain={view.marginExplain}>
        <div className={`-mx-1 rounded-b-lg border-t border-bg-border px-1 pb-0.5 pt-2.5 transition-colors duration-700 ${isProfitFlashing ? "bg-accent-primary/10" : ""}`}>
          <div className="text-xs font-medium text-zinc-500">Margine pulito</div>
          <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span
              className={`whitespace-nowrap text-[length:clamp(15px,8cqw,19px)] font-bold tabular-nums ${
                view.netProfit < 0 ? "text-accent-red" : "text-accent-primary"
              }`}
            >
              {money(view.netProfit)}
            </span>
            <VariationPill variation={view.profitVariation} />
          </div>
          {marginShare !== null && (
            <div className="mt-0.5 text-[11.5px] text-zinc-500">{pct1(marginShare)}% dell’incasso</div>
          )}
        </div>
      </CalcExplainPopover>

      <div className="flex flex-col gap-3">
        <div className="-mx-1 space-y-1 border-t border-bg-border px-1 pt-2.5 text-xs">
          <FigureRow label="Costi" value={money(view.costs)} isStrong />
          <FigureRow label="Ads" value={money(view.adSpend)} />
          {costRows.map((row) => (
            <FigureRow key={row.label} label={row.label} value={rowValue(row)} />
          ))}
          <FigureRow label={view.vatLabel} value={money(view.vat)} isDivided />
          {isShown(payoutRow) && <FigureRow label={payoutRow.label} value={rowValue(payoutRow)} />}
        </div>
        {adspay}
      </div>

      <span
        role="button"
        tabIndex={0}
        onClick={openDetail}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          openDetail(event);
        }}
        className="mt-auto inline-flex w-full items-center justify-center gap-0.5 rounded-lg py-1.5 text-[12.5px] font-semibold text-zinc-400 transition-colors hover:text-accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
      >
        Apri dettaglio <ChevronRight size={14} aria-hidden />
      </span>
    </button>
  );
}
