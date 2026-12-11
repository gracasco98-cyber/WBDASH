import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const css = readFileSync(path.join(__dirname, "globals.css"), "utf8");
const tailwindConfig = require("../../tailwind.config.js");
const tailwindColors = require("tailwindcss/colors");

// The light theme is a warm grey: these cool slate/gray hexes must not come back.
const COOL_GREYS = [
  "#0f172a", "#111827", "#1e293b", "#334155", "#475569", "#64748b", "#6b7280",
  "#94a3b8", "#cbd5e1", "#e2e8f0", "#e4e5ef", "#f1f5f9", "#f8fafc", "#f5f6fa", "#f0f1f6",
];

function lightRules(source: string): string[] {
  return [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selector]) => selector.includes('[data-theme="light"]'))
    .map(([rule]) => rule);
}

describe("warm light theme", () => {
  it("uses no cool slate greys in light-theme rules", () => {
    const offenders = lightRules(css).flatMap((rule) =>
      COOL_GREYS.filter((hex) => rule.toLowerCase().includes(hex)).map((hex) => `${hex} in ${rule.trim().slice(0, 60)}`),
    );
    expect(offenders).toEqual([]);
  });

  it("paints the page background warm grey", () => {
    expect(css).toMatch(/\[data-theme="light"\] body \{\s*background-color: #f3f1ed !important;/);
  });

  it("sets Figtree as the interface font", () => {
    expect(css).toContain("--font-geist: 'Figtree', system-ui, sans-serif;");
    expect(css).toContain("family=Figtree:ital,wght@0,300..900;1,300..900");
  });

  it("resolves Tailwind slate and gray to the warm stone scale", () => {
    expect(tailwindConfig.theme.extend.colors.slate).toEqual(tailwindColors.stone);
    expect(tailwindConfig.theme.extend.colors.gray).toEqual(tailwindColors.stone);
  });
});
