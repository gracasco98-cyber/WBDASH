"use client";
import { useState } from "react";
import { paceInsight, type HourlyPace, type PaceClock } from "@/lib/hourlyPace";
import HourlyPaceChart, { type PaceMode } from "./HourlyPaceChart";
import HourlyPaceTable from "./HourlyPaceTable";
import { BAND, Kpi, LegendItem, TODAY, YESTERDAY, eur } from "./paceTheme";

const MODES: { key: PaceMode; label: string }[] = [
  { key: "cumulative", label: "Cumulato" },
  { key: "hourly", label: "Per ora" },
  { key: "table", label: "Tabella" },
];

interface Props {
  pace: HourlyPace | null; // null until the first load
  clock: PaceClock;
  hasError: boolean;
  title: string;
  titleId: string;
}

/** Today hour by hour vs yesterday and the previous 7 days. Data comes from the caller. */
export default function HourlyPaceView({ pace, clock, hasError, title, titleId }: Props) {
  const [mode, setMode] = useState<PaceMode>("cumulative");

  return (
    <section aria-labelledby={titleId} className="rounded-xl border border-bg-border bg-bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* The title wraps before the view switch does, so the switch stays put when the subtitle changes. */}
        <div className="min-w-0 grow basis-48">
          <h2 id={titleId} className="text-sm font-semibold text-zinc-100">{title}</h2>
          <p className="mt-0.5 text-[10px] text-zinc-500">
            {mode === "cumulative" ? "Incasso IVA inclusa, cumulato dalla mezzanotte" : "Incasso IVA inclusa per ora · l\u2019ora in corso è parziale"}
          </p>
        </div>
        <div role="tablist" aria-label="Vista" className="flex shrink-0 rounded-lg border border-bg-border p-0.5 text-xs">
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
              : <HourlyPaceChart pace={pace} mode={mode} currentHour={clock.hour} />}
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
