"use client";
import { useHourlyPace } from "@/hooks/useHourlyPace";
import HourlyPaceView from "./HourlyPaceView";

interface Props {
  marketplace: string;
  isAmazonMp: boolean;
  amazonMpCode: string | null;
  refreshKey: number;
}

/** Home "Ritmo di oggi": all channels (or the selected one), hour by hour. */
export default function HourlyPaceCard(props: Props) {
  const { pace, clock, hasError } = useHourlyPace(props);
  return <HourlyPaceView pace={pace} clock={clock} hasError={hasError} title="Ritmo di oggi, ora per ora" titleId="hourly-pace-title" />;
}
