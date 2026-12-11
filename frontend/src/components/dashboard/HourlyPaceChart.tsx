"use client";
import {
  Area, CartesianGrid, ComposedChart, Line, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import type { HourlyPace } from "@/lib/hourlyPace";
import { AXIS_TEXT, BAND, GRID, TODAY, YESTERDAY, axisEur, eur } from "./paceTheme";

export type PaceMode = "cumulative" | "hourly" | "table";
const X_TICKS = ["00:00", "03:00", "06:00", "09:00", "12:00", "15:00", "18:00", "21:00"];

interface TipRow {
  hour: number; label: string; today: number | null; yesterday: number; band: [number, number];
  todayHourly: number | null; yesterdayHourly: number;
  todayHourlyDone: number | null; // complete hours only: the hour in progress would read as a drop
  isPartial: boolean;
}

function PaceTooltip({ active, payload, mode }: { active?: boolean; payload?: { payload: TipRow }[]; mode: PaceMode }) {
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

export default function HourlyPaceChart({ pace, mode, currentHour }: { pace: HourlyPace; mode: Exclude<PaceMode, "table">; currentHour: number }) {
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
