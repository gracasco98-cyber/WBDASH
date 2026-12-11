import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

// UTF-8 text that was once read as Windows-1252 and saved again turns "à" into "Ã ",
// "−" into "âˆ’" and flags into "ðŸ‡®…" — and those broken strings end up on screen.
// These sequences never occur in correct Italian or English source text.
const MOJIBAKE = /Ã[ -¿]|â[\u0080-¿‘-„€™ˆ]|Â[·° ]|ðŸ/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "node_modules" ? [] : sourceFiles(full);
    return /\.(tsx?|css)$/.test(name) ? [full] : [];
  });
}

describe("source encoding", () => {
  it("contains no double-encoded (mojibake) characters", () => {
    const root = path.join(__dirname, "..");
    const offenders = sourceFiles(root)
      .filter((file) => !file.endsWith("source-encoding.test.ts"))
      .filter((file) => MOJIBAKE.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(root, file));
    expect(offenders).toEqual([]);
  });
});
