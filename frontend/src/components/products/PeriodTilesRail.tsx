"use client";
import { Children, useState, type ReactNode, type UIEvent } from "react";

/**
 * The row of period tiles. On a phone it is a swipeable strip, one tile at a
 * time with the next one peeking, and dots underneath saying which tile is in
 * view. From `sm` up it is a plain grid (3 columns, then 5) and the dots go.
 */
export default function PeriodTilesRail({ children }: { children: ReactNode }) {
  const count = Children.count(children);
  const [current, setCurrent] = useState(0);

  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const strip = event.currentTarget;
    const maxScroll = strip.scrollWidth - strip.clientWidth;
    if (maxScroll <= 0) return;
    setCurrent(Math.round((strip.scrollLeft / maxScroll) * (count - 1)));
  };

  return (
    <div>
      {/* Padding inside the scroller keeps the selected tile's ring and the
          hover lift from being clipped by overflow-x-auto. */}
      <div
        onScroll={onScroll}
        className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto p-1 scrollbar-hide sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:p-0.5 lg:grid-cols-5"
      >
        {children}
      </div>
      {count > 1 && (
        <div aria-hidden className="mt-1.5 flex justify-center gap-1.5 sm:hidden">
          {Array.from({ length: count }, (_, i) => (
            <span
              key={i}
              data-rail-dot={i === current ? "current" : "other"}
              className={`h-1.5 rounded-full transition-all duration-200 ${
                i === current ? "w-[18px] bg-accent-primary" : "w-1.5 bg-zinc-500/40"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
