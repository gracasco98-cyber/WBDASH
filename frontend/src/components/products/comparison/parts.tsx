import type { ChannelTag, FigureKey, RowFigures } from "@/lib/productsComparison";
import { variation } from "@/lib/productsComparison";
import { fmtEur, fmtNum, fmtPct } from "@/lib/fmt";

type Kind = "count" | "money" | "cost" | "pct";

export interface ComparisonColumn {
  key: FigureKey;
  label: string;
  kind: Kind;
}

export const COMPARISON_COLUMNS: ComparisonColumn[] = [
  { key: "units", label: "Unità", kind: "count" },
  { key: "sales", label: "Incasso", kind: "money" },
  { key: "ads", label: "Ads", kind: "cost" },
  { key: "fees", label: "Fee", kind: "cost" },
  { key: "cogs", label: "COGS", kind: "cost" },
  { key: "netProfit", label: "Margine pulito", kind: "money" },
  { key: "marginPct", label: "Margine %", kind: "pct" },
];

const oneDecimal = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Margin change in percentage points: "+1,2 pt", "−0,4 pt". */
const points = (value: number) => `${value >= 0 ? "+" : "−"}${oneDecimal.format(Math.abs(value))} pt`;

/** Costs read as money going out, as in the approved mockup: "−822,56 €". */
export function formatFigure(kind: Kind, value: number | null, dec = 2): string {
  if (value === null) return "—";
  if (kind === "count") return fmtNum(Math.round(value));
  if (kind === "pct") return fmtPct(value);
  if (kind === "cost") return value === 0 ? fmtEur(0, dec) : fmtEur(-value, dec);
  return fmtEur(value, dec);
}

/** The small line under a value: the comparison figure, in whole euros as
 *  in the mockup, and the change, green when it is good news (a cost going
 *  down counts as good). */
export function ChangeLine({ column, now, before }: { column: ComparisonColumn; now: RowFigures; before: RowFigures }) {
  const current = now[column.key];
  const previous = before[column.key];
  if (current === null && previous === null) return null;

  if (column.kind === "pct") {
    const delta = current !== null && previous !== null ? current - previous : null;
    return (
      <div className="mt-0.5 whitespace-nowrap text-[11px] text-zinc-500">
        {formatFigure("pct", previous)}
        {delta !== null && <Change isGood={delta >= 0} text={points(delta)} />}
      </div>
    );
  }
  const change = variation(current, previous);
  const isGood = change !== null && (column.kind === "cost" ? change <= 0 : change >= 0);
  return (
    <div className="mt-0.5 whitespace-nowrap text-[11px] text-zinc-500">
      {formatFigure(column.kind, previous, 0)}
      {change !== null && <Change isGood={isGood} text={`${change >= 0 ? "↑" : "↓"}${fmtPct(Math.abs(change))}`} />}
    </div>
  );
}

function Change({ isGood, text }: { isGood: boolean; text: string }) {
  return <span className={`ml-1 font-medium ${isGood ? "text-accent-primary" : "text-accent-red"}`}>{text}</span>;
}

const TAG_STYLE: Record<ChannelTag, string> = {
  AMZ: "bg-accent-amber/15 text-accent-amber",
  SHOP: "bg-accent-primary/10 text-accent-primary",
  RED: "bg-accent-blue/10 text-accent-blue",
};
const TAG_NAME: Record<ChannelTag, string> = { AMZ: "Amazon", SHOP: "Shopify", RED: "Redcare" };

export function TagBadge({ tag }: { tag: ChannelTag }) {
  return (
    <span
      title={TAG_NAME[tag]}
      className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${TAG_STYLE[tag]}`}
    >
      {tag}
    </span>
  );
}
