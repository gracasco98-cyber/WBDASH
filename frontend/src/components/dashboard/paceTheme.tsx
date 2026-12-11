"use client";
// Shared look of the pace charts (home "Ritmo di oggi", product hourly and weekly views).
import { fmtEur, fmtEurCompact } from "@/lib/fmt";

// Validated pair (CVD-safe on white): current period in ink blue, comparison in ochre.
export const TODAY = "#2563d6";
export const YESTERDAY = "#b9832f";
export const BAND = "rgba(37, 99, 214, 0.12)";
export const GRID = "#ece8e1";
export const AXIS_TEXT = "#78726c";

export const eur = (v: number) => fmtEur(v, 0);
// Same "€" prefix on every tick: fmtEurCompact writes "€1,5k" but has no prefix below 1000.
export const axisEur = (v: number) => (Math.abs(v) >= 1000 ? fmtEurCompact(v) : `€${Math.round(v)}`);

export function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0">
      {/* Two lines on phones, so the values line up when one label wraps. */}
      <p className="min-h-[2lh] text-[10px] uppercase tracking-wider text-zinc-500 sm:min-h-0">{label}</p>
      <p className="mt-0.5 text-lg font-semibold text-zinc-100">{value}</p>
      {hint && <p className="text-[10px] text-zinc-500">{hint}</p>}
    </div>
  );
}

export function LegendItem({ color, label, dashed, area }: { color: string; label: string; dashed?: boolean; area?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {area ? (
        <span className="h-2.5 w-4 rounded-sm" style={{ background: color }} />
      ) : (
        <span className="w-4 border-t-2" style={{ borderColor: color, borderTopStyle: dashed ? "dashed" : "solid" }} />
      )}
      <span>{label}</span>
    </span>
  );
}
