import { describe, it, expect } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import PeriodTilesRail from "./PeriodTilesRail";

function renderRail(count: number) {
  const { container } = render(
    <PeriodTilesRail>
      {Array.from({ length: count }, (_, i) => <div key={i}>riquadro {i}</div>)}
    </PeriodTilesRail>,
  );
  const strip = container.firstElementChild!.firstElementChild as HTMLElement;
  const dots = () => Array.from(container.querySelectorAll("[data-rail-dot]"));
  const current = () => dots().findIndex((dot) => dot.getAttribute("data-rail-dot") === "current");
  return { strip, dots, current };
}

describe("PeriodTilesRail", () => {
  it("shows one dot per tile, the first one current", () => {
    const { dots, current } = renderRail(5);
    expect(dots()).toHaveLength(5);
    expect(current()).toBe(0);
  });

  it("moves the current dot as the strip is swiped", () => {
    const { strip, current } = renderRail(5);
    Object.defineProperty(strip, "scrollWidth", { configurable: true, value: 1400 });
    Object.defineProperty(strip, "clientWidth", { configurable: true, value: 400 });

    strip.scrollLeft = 500; // halfway: the third of five tiles
    fireEvent.scroll(strip);
    expect(current()).toBe(2);

    strip.scrollLeft = 1000; // the end: the last tile
    fireEvent.scroll(strip);
    expect(current()).toBe(4);
  });

  it("shows no dots for a single tile", () => {
    const { dots } = renderRail(1);
    expect(dots()).toHaveLength(0);
  });
});
