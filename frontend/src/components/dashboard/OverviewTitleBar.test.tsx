import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import OverviewTitleBar from "./OverviewTitleBar";

// The filters have their own tests; here only what the title bar adds.
vi.mock("./FilterBar", () => ({ default: () => <div data-testid="filters" /> }));
vi.mock("./GlobalPeriodSelector", () => ({ default: () => <div data-testid="period" /> }));

const base = {
  now: new Date(2026, 11, 11, 16, 15, 2),
  marketplace: "all",
  setMarketplace: vi.fn(),
  status: "all",
  setStatus: vi.fn(),
  selectedProduct: null,
  onSelectProduct: vi.fn(),
};

describe("OverviewTitleBar", () => {
  it("shows the title, the live date and time, and the filters on the same bar", () => {
    render(<OverviewTitleBar {...base} />);
    expect(screen.getByRole("heading", { level: 1, name: "Panoramica vendite" })).toBeInTheDocument();
    expect(screen.getByText("venerdì 11 dicembre · ore 16:15:02")).toBeInTheDocument();
    expect(screen.getByTestId("filters")).toBeInTheDocument();
    expect(screen.getByTestId("period")).toBeInTheDocument();
  });

  it("shows no time before mount, so the server page carries no clock", () => {
    render(<OverviewTitleBar {...base} now={null} />);
    expect(screen.queryByText(/ore \d/)).not.toBeInTheDocument();
  });

  it("offers to clear the filters only when one is set, and clears both", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<OverviewTitleBar {...base} />);
    expect(screen.queryByRole("button", { name: /azzera filtri/i })).not.toBeInTheDocument();

    const setMarketplace = vi.fn();
    const setStatus = vi.fn();
    rerender(<OverviewTitleBar {...base} status="paid" setMarketplace={setMarketplace} setStatus={setStatus} />);
    await user.click(screen.getByRole("button", { name: /azzera filtri/i }));
    expect(setMarketplace).toHaveBeenCalledWith("all");
    expect(setStatus).toHaveBeenCalledWith("all");
  });
});
