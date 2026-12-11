import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import PeriodTileCard, { type PeriodTileView } from "./PeriodTileCard";

const explain = { title: "Incasso", intro: "", lines: [], total: { label: "Totale", amount: 0 } };

function makeView(overrides: Partial<PeriodTileView> = {}): PeriodTileView {
  return {
    label: "Oggi",
    dateLabel: "11 dic",
    active: false,
    hasAny: true,
    isSettled: true,
    sales: 1000,
    units: 39,
    refundCount: 2,
    netProfit: 250,
    costs: 400,
    adSpend: 60,
    feeRows: [{ label: "Fee Amazon", value: 150 }],
    redcareShipping: 4.36,
    vatLabel: "IVA totale",
    vat: 180,
    payout: 700,
    salesVariation: null,
    profitVariation: null,
    realAcos: 0.06,
    incassoExplain: explain,
    marginExplain: { ...explain, title: "Margine pulito" },
    ...overrides,
  };
}

function renderCard(view: PeriodTileView, handlers = { onSelect: vi.fn(), onOpenDetail: vi.fn() }) {
  const utils = render(<PeriodTileCard view={view} index={0} {...handlers} />);
  return { ...utils, ...handlers, tile: screen.getByRole("button", { name: view.label }) };
}

describe("PeriodTileCard", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("shows the period's name and its short dates", () => {
    const { tile } = renderCard(makeView({ label: "7 giorni", dateLabel: "5 – 11 dic" }));
    expect(tile).toHaveTextContent("7 giorni");
    expect(tile).toHaveTextContent("5 – 11 dic");
  });

  it("shows every figure as — while loading, including rows a channel may not have", () => {
    const { tile } = renderCard(makeView({ hasAny: false, redcareShipping: null, payout: null }));
    expect(within(tile).getByText("Spedizioni Redcare")).toBeInTheDocument();
    expect(within(tile).getByText("Payout Amazon")).toBeInTheDocument();
    expect(within(tile).queryByText(/€/)).not.toBeInTheDocument();
  });

  it("hides the rows the channel does not have once the figures arrive", () => {
    const { tile } = renderCard(makeView({ redcareShipping: null, payout: null }));
    expect(within(tile).queryByText("Spedizioni Redcare")).not.toBeInTheDocument();
    expect(within(tile).queryByText("Payout Amazon")).not.toBeInTheDocument();
    expect(within(tile).getByText("Fee Amazon")).toBeInTheDocument();
  });

  it("says «1 reso» in the singular and «2 resi» in the plural", () => {
    const { rerender } = render(<PeriodTileCard view={makeView({ refundCount: 1 })} index={0} onSelect={vi.fn()} onOpenDetail={vi.fn()} />);
    expect(screen.getByText("39 unità · 1 reso")).toBeInTheDocument();
    rerender(<PeriodTileCard view={makeView({ refundCount: 2 })} index={0} onSelect={vi.fn()} onOpenDetail={vi.fn()} />);
    expect(screen.getByText("39 unità · 2 resi")).toBeInTheDocument();
  });

  it("puts the thousands point in 4-digit unit counts too", () => {
    renderCard(makeView({ units: 3120, refundCount: 14 }));
    expect(screen.getByText("3.120 unità · 14 resi")).toBeInTheDocument();
  });

  it("shows the margin as a share of revenue, but not when the margin is negative", () => {
    const { rerender } = render(<PeriodTileCard view={makeView()} index={0} onSelect={vi.fn()} onOpenDetail={vi.fn()} />);
    expect(screen.getByText("25,0% dell’incasso")).toBeInTheDocument();
    rerender(<PeriodTileCard view={makeView({ netProfit: -50 })} index={0} onSelect={vi.fn()} onOpenDetail={vi.fn()} />);
    expect(screen.queryByText(/dell’incasso/)).not.toBeInTheDocument();
  });

  it("writes a change the Italian way, with an arrow, and says it is Amazon only", () => {
    renderCard(makeView({
      salesVariation: { percentage: 12.46, isPositive: true },
      profitVariation: { percentage: -3, isPositive: false },
    }));
    const up = screen.getByText("+12,5%");
    expect(up).toHaveTextContent("↑+12,5%");
    expect(up).toHaveAttribute("title", expect.stringContaining("sole vendite Amazon"));
    expect(screen.getByText("−3,0%")).toHaveTextContent("↓−3,0%");
  });

  it("shows no badge at all when there is nothing to compare with", () => {
    const { tile } = renderCard(makeView());
    expect(within(tile).queryByText(/%$/)).not.toBeInTheDocument();
  });

  it("highlights Incasso for a moment when a live update changes it, not when the first figures arrive", () => {
    vi.useFakeTimers();
    const props = { index: 0, onSelect: vi.fn(), onOpenDetail: vi.fn() };
    const { rerender } = render(<PeriodTileCard view={makeView({ hasAny: false, isSettled: false })} {...props} />);
    // Amazon answers first, then Shopify/Redcare adds its part: still the first load.
    rerender(<PeriodTileCard view={makeView({ sales: 600, isSettled: false })} {...props} />);
    rerender(<PeriodTileCard view={makeView({ sales: 1000 })} {...props} />);
    const incasso = () => screen.getByText("Incasso (IVA incl.)").parentElement!;
    expect(incasso()).not.toHaveClass("bg-accent-primary/10");

    rerender(<PeriodTileCard view={makeView({ sales: 1200 })} {...props} />);
    expect(incasso()).toHaveClass("bg-accent-primary/10");

    act(() => { vi.advanceTimersByTime(900); });
    expect(incasso()).not.toHaveClass("bg-accent-primary/10");

    // A change followed at once by a reload ("not settled") does not stay lit.
    rerender(<PeriodTileCard view={makeView({ sales: 1300 })} {...props} />);
    rerender(<PeriodTileCard view={makeView({ sales: 1300, isSettled: false })} {...props} />);
    expect(incasso()).not.toHaveClass("bg-accent-primary/10");
  });

  it("opens the detail without selecting the period, by click and by keyboard", () => {
    const { onSelect, onOpenDetail } = renderCard(makeView());
    const open = screen.getByRole("button", { name: /apri dettaglio/i });
    fireEvent.click(open);
    fireEvent.keyDown(open, { key: "Enter" });
    expect(onOpenDetail).toHaveBeenCalledTimes(2);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("marks the selected period with the accent border", () => {
    const { tile } = renderCard(makeView({ active: true }));
    expect(tile).toHaveAttribute("aria-pressed", "true");
    expect(tile).toHaveClass("border-accent-primary");
  });
});
