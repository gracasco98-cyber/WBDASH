import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HourlyPaceCard from "./HourlyPaceCard";
import { buildHourlyPace, previousDates } from "@/lib/hourlyPace";

// jsdom has no ResizeObserver; Recharts' ResponsiveContainer constructs one on mount.
if (typeof globalThis.ResizeObserver === "undefined") {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}

const clock = { date: "2026-12-11", hour: 14, minute: 30 };
const hourly = (date: string, perHour: number) =>
  Array.from({ length: 24 }, (_, h) => ({ time: `${date}T${String(h).padStart(2, "0")}:00`, revenue: perHour }));
const pace = buildHourlyPace(
  [...previousDates(clock.date, 7).flatMap((d) => hourly(d, 100)), ...hourly(clock.date, 120)],
  clock,
);

const hookMock = vi.fn();
vi.mock("@/hooks/useHourlyPace", () => ({ useHourlyPace: (...args: unknown[]) => hookMock(...args) }));

const props = { marketplace: "all", isAmazonMp: false, amazonMpCode: null, refreshKey: 1 };

describe("HourlyPaceCard", () => {
  beforeEach(() => hookMock.mockReset().mockReturnValue({ pace, clock, hasError: false }));

  it("shows today so far, yesterday at this time and the plain-language reading", () => {
    render(<HourlyPaceCard {...props} />);
    expect(screen.getByRole("heading", { name: "Ritmo di oggi, ora per ora" })).toBeInTheDocument();
    expect(screen.getByText("Oggi finora")).toBeInTheDocument();
    expect(screen.getByText(/^1\.?800\s€$/)).toBeInTheDocument(); // 15 hours × 120 € (the "." needs PR #100)
    expect(screen.getByText(/Sopra ieri del 24% alla stessa ora, sopra il massimo/)).toBeInTheDocument();
  });

  it("switches to a table with one row per hour up to now", async () => {
    const user = userEvent.setup();
    render(<HourlyPaceCard {...props} />);
    await user.click(screen.getByRole("tab", { name: "Tabella" }));
    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(1 + 15); // header + 00:00..14:00
    expect(screen.getByRole("cell", { name: "13:00" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "14:00 · in corso" })).toBeInTheDocument();
  });

  it("names every series in a legend", () => {
    render(<HourlyPaceCard {...props} />);
    for (const name of ["Oggi", "Ieri", "Intervallo ultimi 7 giorni"]) {
      expect(screen.getByText(name, { selector: "[data-legend] *" })).toBeInTheDocument();
    }
  });

  it("says when hourly data could not be loaded", () => {
    hookMock.mockReturnValue({ pace: null, clock, hasError: true });
    render(<HourlyPaceCard {...props} />);
    expect(screen.getByText(/Dati orari non disponibili/)).toBeInTheDocument();
  });
});
