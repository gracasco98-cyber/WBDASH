"use client";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { weekInsight, type WeekComparison, type WeekDay } from "@/lib/weekComparison";
import { AXIS_TEXT, GRID, Kpi, LegendItem, TODAY, YESTERDAY, axisEur, eur } from "@/components/dashboard/paceTheme";

type Mode = "chart" | "table";

interface Props {
  week: WeekComparison | null; // null until loaded
  hasError: boolean;
  title: string;
  titleId: string;
}

const signed = (v: number | null) =>
  v === null ? "—" : `${Math.round(v) > 0 ? "+" : Math.round(v) < 0 ? "−" : ""}${Math.abs(Math.round(v))}%`;

function DayTooltip({ active, payload }: { active?: boolean; payload?: { payload: WeekDay }[] }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-lg border border-bg-border bg-bg-card px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-zinc-100">{d.label}{d.isToday ? " · in corso" : ""}</p>
      <p className="text-zinc-300"><span style={{ color: TODAY }}>●</span> {eur(d.revenue)} · {d.units} unità</p>
      <p className="text-zinc-300"><span style={{ color: YESTERDAY }}>●</span> {eur(d.lastWeekRevenue)} · {d.lastWeekUnits} unità (giorno intero)</p>
    </div>
  );
}

function WeekTable({ days }: { days: WeekDay[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs tabular-nums">
        <thead>
          <tr className="text-left text-[10px] uppercase tracking-wider text-zinc-500">
            <th scope="col" className="py-1.5 pr-3 font-medium">Giorno</th>
            <th scope="col" className="py-1.5 pr-3 text-right font-medium">Incasso</th>
            <th scope="col" className="py-1.5 pr-3 text-right font-medium">Settimana prima</th>
            <th scope="col" className="py-1.5 pr-3 text-right font-medium">Differenza</th>
            <th scope="col" className="py-1.5 text-right font-medium">Unità</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-bg-border">
          {days.map((d) => {
            const diff = d.revenue - d.lastWeekRevenue;
            const tone = d.isToday ? "text-zinc-500" : diff > 0 ? "text-accent-primary" : diff < 0 ? "text-accent-red" : "text-zinc-500";
            return (
              <tr key={d.date}>
                <td className="py-1.5 pr-3 text-zinc-400">{d.isToday ? `${d.label} · in corso` : d.label}</td>
                <td className="py-1.5 pr-3 text-right text-zinc-100">{eur(d.revenue)}</td>
                <td className="py-1.5 pr-3 text-right text-zinc-400">{eur(d.lastWeekRevenue)}</td>
                {/* Today is partial: against a full day it would always read as a drop. */}
                <td className={`py-1.5 pr-3 text-right ${tone}`}>
                  {d.isToday ? "—" : `${diff > 0 ? "↑ +" : diff < 0 ? "↓ " : ""}${eur(diff)}`}
                </td>
                <td className="py-1.5 text-right text-zinc-300">{d.units} <span className="text-zinc-500">/ {d.lastWeekUnits}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The last 7 days against the same weekdays a week earlier. */
export default function WeekComparisonView({ week, hasError, title, titleId }: Props) {
  const [mode, setMode] = useState<Mode>("chart");
  return (
    <section aria-labelledby={titleId} className="rounded-xl border border-bg-border bg-bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* The title wraps before the view switch does, so the switch stays put when the subtitle changes. */}
        <div className="min-w-0 grow basis-48">
          <h2 id={titleId} className="text-sm font-semibold text-zinc-100">{title}</h2>
          <p className="mt-0.5 text-[10px] text-zinc-500">Incasso IVA inclusa per giorno · oggi è in corso</p>
        </div>
        <div role="tablist" aria-label="Vista" className="flex shrink-0 rounded-lg border border-bg-border p-0.5 text-xs">
          {(["chart", "table"] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
              className={`rounded-md px-2.5 py-1 transition-colors ${mode === m ? "bg-bg-hover font-medium text-zinc-100" : "text-zinc-500 hover:text-zinc-300"}`}>
              {m === "chart" ? "Grafico" : "Tabella"}
            </button>
          ))}
        </div>
      </div>

      {!week ? (
        hasError
          ? <p className="mt-6 text-xs text-accent-red">Dati settimanali non disponibili al momento. Riprova tra poco.</p>
          : <div className="mt-4 h-[300px] animate-pulse rounded-lg bg-white/5" aria-label="Caricamento" />
      ) : (
        <>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <Kpi label="Ultimi 7 giorni" value={eur(week.revenue)} hint={`${signed(week.revenuePct)} sulla settimana prima`} />
            <Kpi label="Settimana prima" value={eur(week.lastWeekRevenue)} hint="fino alla stessa ora" />
            <Kpi label="Unità" value={String(Math.round(week.units))} hint={`${signed(week.unitsPct)} · erano ${Math.round(week.lastWeekUnits)}`} />
          </div>
          <p className="mt-3 text-xs text-zinc-300">{weekInsight(week, eur)}</p>
          {hasError && <p className="mt-1 text-[10px] text-accent-amber">Aggiornamento non riuscito: dati dell&apos;ultimo caricamento.</p>}
          <div className="mt-3">
            {mode === "table" ? <WeekTable days={week.days} /> : (
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={week.days} barGap={2} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} stroke={GRID} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: AXIS_TEXT }} tickLine={false} axisLine={{ stroke: GRID }} />
                    <YAxis width={56} tickFormatter={axisEur} tick={{ fontSize: 10, fill: AXIS_TEXT }} tickLine={false} axisLine={false} />
                    <Tooltip content={<DayTooltip />} cursor={{ fill: "rgba(120, 114, 108, 0.08)" }} />
                    <Bar dataKey="lastWeekRevenue" fill={YESTERDAY} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    <Bar dataKey="revenue" fill={TODAY} radius={[4, 4, 0, 0]} animationDuration={600}>
                      {/* Today's bar is lighter: the day is still in progress. */}
                      {week.days.map((d) => <Cell key={d.date} fillOpacity={d.isToday ? 0.45 : 1} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
          {mode === "chart" && (
            <div data-legend className="mt-2 flex flex-wrap gap-4 text-[10px] text-zinc-400">
              {/* Same order as the bars: the week before on the left, this week on the right. */}
              <LegendItem color={YESTERDAY} label="Stesso giorno, settimana prima" area />
              <LegendItem color={TODAY} label="Ultimi 7 giorni" area />
            </div>
          )}
        </>
      )}
    </section>
  );
}
