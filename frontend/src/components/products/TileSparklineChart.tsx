import type { TileSparkline } from "@/lib/tileHourly";

/** Under the line: what the solid and the dashed line are ("━ oggi ┅ ieri"),
 *  or a plain caption. The full sentence is in the tooltip. */
export function TileSparklineCaption({ sparkline }: { sparkline: TileSparkline }) {
  const { legend, caption } = sparkline;
  const text = legend ? `${legend.values}, tratteggio ${legend.compare}, ${caption}` : caption;
  return (
    <div data-sparkline-caption title={text} className="mt-0.5 flex items-center gap-1.5 truncate pr-5 text-[10.5px] text-zinc-500">
      {legend ? (
        <>
          <span aria-hidden className="h-0.5 w-2.5 shrink-0 rounded-full bg-accent-blue" />
          <span>{legend.values}</span>
          <span aria-hidden className="ml-1 w-2.5 shrink-0 border-t-[1.5px] border-dashed border-zinc-400" />
          <span className="truncate">{legend.compare}</span>
        </>
      ) : (
        <span className="truncate">{caption}</span>
      )}
    </div>
  );
}

const W = 100;
const H = 32;
const PAD = 2;

/** A tile's small line: the period over a soft area, the comparison dashed
 *  behind it, and a dot at "now" while the day is still running. */
export default function TileSparklineChart({ sparkline }: { sparkline: TileSparkline }) {
  const { values, compare = [], slots, endAt } = sparkline;
  const all = [...values, ...compare];
  const max = Math.max(...all, 0);
  const min = Math.min(...all, 0);
  const range = max - min || 1;
  const xOf = (i: number, count: number) => {
    const slot = i === count - 1 && endAt !== undefined ? endAt : i;
    return (Math.min(slot, slots) / slots) * W;
  };
  const yOf = (v: number) => H - PAD - ((v - min) / range) * (H - 2 * PAD);
  const pointsOf = (series: number[]) => series.map((v, i) => `${xOf(i, series.length)},${yOf(v)}`).join(" ");

  const line = pointsOf(values);
  const lastX = xOf(values.length - 1, values.length);
  const lastY = yOf(values[values.length - 1]);

  return (
    <div className="relative">
      <svg
        data-sparkline
        aria-hidden
        width="100%"
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="block text-accent-blue"
      >
        {compare.length > 1 && (
          <polyline
            data-sparkline-compare
            points={pointsOf(compare)}
            fill="none"
            stroke="currentColor"
            className="text-zinc-400"
            strokeWidth={1.5}
            strokeDasharray="3 3"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <polygon points={`0,${H} ${line} ${lastX},${H}`} fill="currentColor" opacity={0.12} />
        <polyline
          points={line}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {endAt !== undefined && (
        // An HTML dot, not an SVG circle: the stretched viewBox would squash it.
        <span
          data-sparkline-now
          aria-hidden
          className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent-blue ring-2 ring-bg-card motion-safe:animate-pulse-dot"
          style={{ left: `${lastX}%`, top: `${(lastY / H) * 100}%` }}
        />
      )}
    </div>
  );
}
