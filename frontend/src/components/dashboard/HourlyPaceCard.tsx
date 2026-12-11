"use client";
import type { HourlyPaceResult } from "@/hooks/useHourlyPace";
import HourlyPaceView from "./HourlyPaceView";

interface Props {
  /** Loaded once by the home page, which also feeds the Oggi/Ieri tiles. */
  hourly: Pick<HourlyPaceResult, "pace" | "clock" | "hasError">;
}

/** Home "Ritmo di oggi": all channels (or the selected one), hour by hour. */
export default function HourlyPaceCard({ hourly }: Props) {
  const { pace, clock, hasError } = hourly;
  return <HourlyPaceView pace={pace} clock={clock} hasError={hasError} title="Ritmo di oggi, ora per ora" titleId="hourly-pace-title" />;
}
