"use client";
import { fmtEur } from "@/lib/fmt";
import type { PaceHour } from "@/lib/hourlyPace";

interface Props {
  hours: PaceHour[];
  currentHour: number;
}

const eur = (v: number) => fmtEur(v, 0);

/** Table view of the pace chart: sales per hour today vs yesterday, up to the current hour. */
export default function HourlyPaceTable({ hours, currentHour }: Props) {
  const rows = hours.filter((h) => h.hour <= currentHour);
  return (
    <div className="max-h-[260px] overflow-auto">
      <table className="w-full text-xs tabular-nums">
        <thead className="sticky top-0 bg-bg-card">
          <tr className="text-left text-[10px] uppercase tracking-wider text-zinc-500">
            <th scope="col" className="py-1.5 pr-3 font-medium">Ora</th>
            <th scope="col" className="py-1.5 pr-3 text-right font-medium">Oggi</th>
            <th scope="col" className="py-1.5 pr-3 text-right font-medium">Ieri</th>
            <th scope="col" className="py-1.5 pr-3 text-right font-medium">Differenza</th>
            <th scope="col" className="py-1.5 text-right font-medium">Cumulato oggi</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-bg-border">
          {rows.map((h) => {
            const diff = (h.todayHourly ?? 0) - h.yesterdayHourly;
            const tone = diff > 0 ? "text-accent-primary" : diff < 0 ? "text-accent-red" : "text-zinc-500";
            const isPartial = h.hour === currentHour;
            return (
              <tr key={h.hour}>
                <td className="py-1.5 pr-3 text-zinc-400">{isPartial ? `${h.label} · in corso` : h.label}</td>
                <td className="py-1.5 pr-3 text-right text-zinc-100">{eur(h.todayHourly ?? 0)}</td>
                <td className="py-1.5 pr-3 text-right text-zinc-400">{eur(h.yesterdayHourly)}</td>
                <td className={`py-1.5 pr-3 text-right ${isPartial ? "text-zinc-500" : tone}`}>
                  {/* A partial hour against a full one would always read as a drop. */}
                  {isPartial ? "—" : `${diff > 0 ? "↑ +" : diff < 0 ? "↓ " : ""}${eur(diff)}`}
                </td>
                <td className="py-1.5 text-right text-zinc-300">{eur(h.today ?? 0)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
