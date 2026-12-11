"use client";
import { useState } from "react";
import {
  Area, CartesianGrid, ComposedChart, Line, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { fmtEur, fmtEurCompact } from "@/lib/fmt";
import { paceInsight, type HourlyPace } from "@/lib/hourlyPace";
import { useHourlyPace } from "@/hooks/useHourlyPace";
import HourlyPaceTable from "./HourlyPaceTable";

// Validated pair (CVD-safe on white): today in ink blue, yesterday in ochre.
const TODAY = "#2563d6";
const YESTERDAY = "#b9832f";
const BAND = "rgba(37, 99, 214, 0.12)";
const GRID = "#ece8e1";
const AXIS_TEXT = "#78726c";
const X_TICKS = ["00:00", "03:00", "06:00", "09:00", "12:00", "15:00", "18:00", "21:00"];

type Mode = "cumulative" | "hourly" | "table";
const MODES: { key: Mode; label: string }[] = [
  { key: "cumulative", label: "Cumulato" },
  { key: "hourly", label: "Per ora" },
  { key: "table", label: "Tabella" },
];

interface Props {
  marketplace: string;
  isAmazonMp: boolean;
  amazonMpCode: string | null;
  refreshKey: number;
}

const eur = (v: number) => fmtEur(v, 0);
// Same "€" prefix on every tick: fmtEurCompact writes "€1,5k" but has no prefix below 1000.
const axisEur = (v: number) => (Math.abs(v) >= 1000 ? fmtEurCompact(v) : `€${Math.round(v)}`);

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</p>
      <p className="mt-0.5 text-lg font-semibold text-zinc-100">{value}</p>
      {hint && <p className="text-[10px] text-zinc-500">{hint}</p>}
    </div>
  );
}

function LegendItem({ color, label, dashed, area }: { color: string; label: string; dashed?: boolean; area?: boolean }) {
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

interface TipRow {
  hour: number; label: string; today: number | null; yesterday: number; band: [number, number];
  todayHourly: number | null; yesterdayHourly: number;
  todayHourlyDone: number | null; // complete hours only: the hour in progress would read as a drop
  isPartial: boolean;
}

function PaceTooltip({ active, payload, mode }: { active?: boolean; payload?: { payload: TipRow }[]; mode: Mode }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const today = mode === "hourly" ? row.todayHourly : row.today;
  const yesterday = mode === "hourly" ? row.yesterdayHourly : row.yesterday;
  return (
    <div className="rounded-lg border border-bg-border bg-bg-card px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-zinc-100">
        {row.label}{mode === "cumulative" ? " · cumulato" : row.isPartial ? " · in corso" : ""}
      </p>
      {today !== null && <p className="text-zinc-300"><span style={{ color: TODAY }}>●</span> Oggi {eur(today)}</p>}
      <p className="text-zinc-300"><span style={{ color: YESTERDAY }}>●</span> Ieri {eur(yesterday)}</p>
      {mode === "cumulative" && (
        <p className="text-zinc-500">Ultimi 7 giorni {eur(row.band[0])}–{eur(row.band[1])}</p>
      )}
    </div>
  );
}

function PaceChart({ pace, mode, currentHour }: { pace: HourlyPace; mode: Exclude<Mode, "table">; currentHour: number }) {
  const data: TipRow[] = pace.hours.map((h) => ({
    ...h,
    band: [h.bandMin, h.bandMax],
    todayHourlyDone: h.hour < currentHour ? h.todayHourly : null,
    isPartial: h.hour === currentHour,
  }));
  const isCumulative = mode === "cumulative";
  const now = pace.hours[currentHour];
  return (
    <div className="h-[220px]">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" ticks={X_TICKS} tickFormatter={(v: string) => v.slice(0, 2)}
            tick={{ fontSize: 10, fill: AXIS_TEXT }} tickLine={false} axisLine={{ stroke: GRID }} />
          <YAxis width={56} tickFormatter={axisEur} tick={{ fontSize: 10, fill: AXIS_TEXT }} tickLine={false} axisLine={false} />
          <Tooltip content={<PaceTooltip mode={mode} />} cursor={{ stroke: AXIS_TEXT, strokeDasharray: "3 3" }} />
          {isCumulative && <Area dataKey="band" stroke="none" fill={BAND} isAnimationActive={false} />}
          <Line dataKey={isCumulative ? "yesterday" : "yesterdayHourly"} stroke={YESTERDAY} strokeWidth={2}
            strokeDasharray="5 4" dot={false} isAnimationActive={false} />
          <Line dataKey={isCumulative ? "today" : "todayHourlyDone"} stroke={TODAY} strokeWidth={2}
            dot={false} connectNulls={false} animationDuration={600} />
          {now && now.today !== null && (
            <ReferenceDot x={now.label} y={isCumulative ? now.today : now.todayHourly ?? 0} r={4}
              fill={TODAY} stroke="#fff" strokeWidth={2} isFront
              shape={(p: { cx?: number; cy?: number }) => (
                <g>
                  <circle cx={p.cx} cy={p.cy} r={8} fill={TODAY} opacity={0.25}
                    className="animate-ping motion-reduce:animate-none" style={{ transformBox: "fill-box", transformOrigin: "center" }} />
                  {/* Hourly view: hollow, because the hour in progress is only partly counted. */}
                  <circle cx={p.cx} cy={p.cy} r={4} fill={isCumulative ? TODAY : "#fff"} stroke={isCumulative ? "#fff" : TODAY} strokeWidth={2} />
                </g>
              )} />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** "Ritmo di oggi": today's sales hour by hour vs yesterday and the previous 7 days. */
export default function HourlyPaceCard(props: Props) {
  const { pace, clock, hasError } = useHourlyPace(props);
  const [mode, setMode] = useState<Mode>("cumulative");

  return (
    <section aria-labelledby="hourly-pace-title" className="rounded-xl border border-bg-border bg-bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="hourly-pace-title" className="text-sm font-semibold text-zinc-100">Ritmo di oggi, ora per ora</h2>
          <p className="mt-0.5 text-[10px] text-zinc-500">
            {mode === "cumulative" ? "Incasso IVA inclusa, cumulato dalla mezzanotte" : "Incasso IVA inclusa per ora · l\u2019ora in corso è parziale"}
          </p>
        </div>
        <div role="tablist" aria-label="Vista" className="flex rounded-lg border border-bg-border p-0.5 text-xs">
          {MODES.map((m) => (
            <button key={m.key} type="button" role="tab" aria-selected={mode === m.key} onClick={() => setMode(m.key)}
              className={`rounded-md px-2.5 py-1 transition-colors ${mode === m.key ? "bg-bg-hover font-medium text-zinc-100" : "text-zinc-500 hover:text-zinc-300"}`}>
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {!pace ? (
        hasError
          ? <p className="mt-6 text-xs text-accent-red">Dati orari non disponibili al momento. Riprova tra poco.</p>
          : <div className="mt-4 h-[300px] animate-pulse rounded-lg bg-white/5" aria-label="Caricamento" />
      ) : (
        <>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <Kpi label="Oggi finora" value={eur(pace.todaySoFar)} hint={`alle ${String(clock.hour).padStart(2, "0")}:${String(clock.minute).padStart(2, "0")}`} />
            <Kpi label="Ieri a quest'ora" value={eur(pace.yesterdayAtNow)} hint={`chiuso a ${eur(pace.yesterdayTotal)}`} />
            <Kpi label="Stima chiusura" value={pace.projectedClose === null ? "—" : eur(Math.round(pace.projectedClose / 10) * 10)}
              hint="mediana ultimi 7 giorni" />
          </div>
          <p className="mt-3 text-xs text-zinc-300">{paceInsight(pace, eur)}</p>
          {hasError && <p className="mt-1 text-[10px] text-accent-amber">Aggiornamento non riuscito: dati dell&apos;ultimo caricamento.</p>}

          <div className="mt-3">
            {mode === "table"
              ? <HourlyPaceTable hours={pace.hours} currentHour={clock.hour} />
              : <PaceChart pace={pace} mode={mode} currentHour={clock.hour} />}
          </div>
          {mode !== "table" && (
            <div data-legend className="mt-2 flex flex-wrap gap-4 text-[10px] text-zinc-400">
              <LegendItem color={TODAY} label="Oggi" />
              <LegendItem color={YESTERDAY} label="Ieri" dashed />
              {mode === "cumulative" && <LegendItem color={BAND} label="Intervallo ultimi 7 giorni" area />}
            </div>
          )}
        </>
      )}
    </section>
  );
}
