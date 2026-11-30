import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../..");
const tokens = readFileSync(path.join(root, "src/styles/tokens.css"), "utf8");
const site = readFileSync(path.join(root, "public/site/site.css"), "utf8");

/** First declaration of a custom property (the light value; dark overrides come later). */
function firstValue(css: string, name: string): string {
  const m = css.match(new RegExp(`${name}\\s*:\\s*([^;]+);`));
  if (!m) throw new Error(`${name} not found`);
  return m[1].trim().toLowerCase();
}

const PAIRS = [
  ["--color-bg", "--p-bg"],
  ["--color-surface", "--p-surface"],
  ["--color-ink", "--p-ink"],
  ["--color-muted", "--p-muted"],
  ["--color-accent", "--p-accent"],
] as const;

describe("token parity between the staff app and the showcase", () => {
  for (const [app, siteName] of PAIRS) {
    it(`${app} equals ${siteName}`, () => {
      expect(firstValue(tokens, app)).toBe(firstValue(site, siteName));
    });
  }
});
