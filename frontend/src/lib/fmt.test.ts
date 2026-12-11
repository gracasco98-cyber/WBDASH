import { describe, expect, it } from "vitest";
import { fmtEur, fmtEurCompact, fmtNum, fmtPct } from "./fmt";

// Italian CLDR data only groups thousands from five digits up ("3328" but "13.328"),
// which made four-digit amounts read differently from the rest of the dashboard.
const NBSP = / /g;

describe("fmt — thousands separator", () => {
  it("groups four-digit integers", () => {
    expect(fmtNum(3328)).toBe("3.328");
    expect(fmtNum(13328)).toBe("13.328");
    expect(fmtNum(950)).toBe("950");
  });

  it("groups four-digit euro amounts", () => {
    expect(fmtEur(3328.11).replace(NBSP, " ")).toBe("3.328,11 €");
    expect(fmtEur(-1121, 0).replace(NBSP, " ")).toBe("-1.121 €");
  });

  it("groups the compact chart format", () => {
    expect(fmtEurCompact(1234.5)).toBe("€1,2k");
    expect(fmtEurCompact(1234567)).toBe("€1.234,6k");
    expect(fmtEurCompact(234.56)).toBe("234,56");
  });

  it("groups large percentages", () => {
    expect(fmtPct(1234.5)).toBe("1.234,5%");
    expect(fmtPct(null)).toBe("—");
  });
});
