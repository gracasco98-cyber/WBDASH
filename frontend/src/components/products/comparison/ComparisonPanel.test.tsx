import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ComparisonPanel from "./ComparisonPanel";
import type { ComparedRow, RowFigures } from "@/lib/productsComparison";

const figures = (over: Partial<RowFigures>): RowFigures => ({
  units: 0, sales: 0, ads: 0, fees: 0, cogs: 0, netProfit: 0, marginPct: null, ...over,
});
const amazon: ComparedRow = {
  key: "IT", label: "Amazon.it", tag: "AMZ",
  current: figures({ units: 1003, sales: 10358.93, ads: 822.56, fees: 3104.2, cogs: 2232.33, netProfit: 1974.43, marginPct: 19.1 }),
  previous: figures({ units: 973, sales: 10902, ads: 790, fees: 3250, cogs: 2180, netProfit: 2105, marginPct: 19.4 }),
  children: [{
    key: "IT-a", label: "Resveratrolo 60 capsule", tag: null,
    current: figures({ units: 400, sales: 4100 }), previous: figures({ units: 380, sales: 3900 }), children: [],
  }],
};
const shop: ComparedRow = {
  key: "shopify-SITO", label: "Sito", tag: "SHOP",
  current: figures({ units: 318, sales: 1712.4, ads: null, fees: null, cogs: null, netProfit: null }),
  previous: figures({ units: 341, sales: 1840, ads: null, fees: null, cogs: null, netProfit: null }),
  children: [{ key: "shopify-SITO-k", label: "Kit Benessere", tag: null, current: figures({ sales: 900 }), previous: figures({ sales: 800 }), children: [] }],
};

const props = {
  title: "Ieri · giovedì 10 dicembre",
  note: "Sotto ogni valore: il dato di mercoledì 9 dicembre e la variazione · clicca una riga per aprirla",
  groupBy: "marketplace" as const,
  onGroupByChange: vi.fn(),
  rows: [shop, amazon],
  isLoading: false,
  hasError: false,
  onRetry: vi.fn(),
  onExport: vi.fn(),
};

const table = () => screen.getByRole("table");
const rowNames = () =>
  within(table()).getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("cell")[0].textContent);

describe("ComparisonPanel", () => {
  it("titles the panel with the period and says what is under each value", () => {
    render(<ComparisonPanel {...props} />);
    expect(screen.getByRole("heading", { name: props.title })).toBeInTheDocument();
    expect(screen.getByText(props.note)).toBeInTheDocument();
  });

  it("shows the biggest channel first with its products open, each value over its comparison", () => {
    render(<ComparisonPanel {...props} />);

    expect(rowNames()).toEqual(["AMZAmazon.it", "Resveratrolo 60 capsule", "SHOPSito"]);
    const amazonRow = within(table()).getAllByRole("row")[1];
    expect(within(amazonRow).getByRole("button", { name: /amazon\.it/i })).toHaveAttribute("aria-expanded", "true");
    // Takings: the value, then the comparison in whole euros and the change.
    expect(amazonRow).toHaveTextContent("10.358,93 €");
    expect(amazonRow).toHaveTextContent("10.902 €↓5,0%");
    // A cost is money going out, and its rise is bad news.
    expect(amazonRow).toHaveTextContent("-822,56 €");
    expect(within(amazonRow).getByText("↑4,1%")).toHaveClass("text-accent-red");
    // Fees went down: good news.
    expect(within(amazonRow).getByText("↓4,5%")).toHaveClass("text-accent-primary");
    // Margin %: the change in points.
    expect(amazonRow).toHaveTextContent("19,4%−0,3 pt");
  });

  it("shows unknown costs as a dash, never as zero", () => {
    render(<ComparisonPanel {...props} />);
    const shopRow = within(table()).getAllByRole("row")[3];
    expect(within(shopRow).getAllByText("—")).toHaveLength(5);
  });

  it("opens and closes a row on click", async () => {
    const user = userEvent.setup();
    render(<ComparisonPanel {...props} />);

    await user.click(within(table()).getByRole("button", { name: /sito/i }));
    expect(rowNames()).toContain("Kit Benessere");
    await user.click(within(table()).getByRole("button", { name: /amazon\.it/i }));
    expect(rowNames()).not.toContain("Resveratrolo 60 capsule");
  });

  it("sorts by a column on click, then the other way", async () => {
    const user = userEvent.setup();
    render(<ComparisonPanel {...props} />);

    await user.click(screen.getByRole("button", { name: "Unità" }));
    expect(screen.getByRole("columnheader", { name: /unità/i })).toHaveAttribute("aria-sort", "descending");
    expect(rowNames()[0]).toBe("AMZAmazon.it");
    await user.click(screen.getByRole("button", { name: /unità/i }));
    expect(screen.getByRole("columnheader", { name: /unità/i })).toHaveAttribute("aria-sort", "ascending");
    expect(rowNames()[0]).toBe("SHOPSito");
  });

  it("switches grouping with the tabs", async () => {
    const user = userEvent.setup();
    const onGroupByChange = vi.fn();
    render(<ComparisonPanel {...props} onGroupByChange={onGroupByChange} />);

    expect(screen.getByRole("tab", { name: "Canale" })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("tab", { name: "Paese" }));
    expect(onGroupByChange).toHaveBeenCalledWith("paese");
  });

  it("has no comparison line when there is no comparison period", () => {
    const today = props.rows.map((row) => ({ ...row, previous: null, children: row.children.map((c) => ({ ...c, previous: null })) }));
    render(<ComparisonPanel {...props} rows={today} />);
    const body = within(table()).getAllByRole("rowgroup")[1];
    expect(body).not.toHaveTextContent("↑");
    expect(body).not.toHaveTextContent("↓");
    expect(body).not.toHaveTextContent("10.902");
  });

  it("has a phone version with one card per row", () => {
    render(<ComparisonPanel {...props} />);
    const cards = screen.getAllByRole("list")[0];
    expect(within(cards).getByText("Amazon.it")).toBeInTheDocument();
    expect(within(cards).getByText("↓ 5,0%")).toBeInTheDocument();
  });

  it("says when the period has no sales, and while it loads", () => {
    const { rerender } = render(<ComparisonPanel {...props} rows={[]} />);
    expect(screen.getByText("Nessuna vendita in questo periodo.")).toBeInTheDocument();
    rerender(<ComparisonPanel {...props} rows={[]} isLoading />);
    expect(screen.getByText("Carico i prodotti…")).toBeInTheDocument();
  });

  it("offers to try again when part of the data is missing, and exports the rows", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const onExport = vi.fn();
    render(<ComparisonPanel {...props} hasError onRetry={onRetry} onExport={onExport} />);

    expect(screen.getByRole("alert")).toHaveTextContent(/una parte dei dati non è arrivata/i);
    await user.click(screen.getByRole("button", { name: /riprova/i }));
    expect(onRetry).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /esporta/i }));
    expect(onExport).toHaveBeenCalled();
  });
});
