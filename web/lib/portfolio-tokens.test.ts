import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./color-contrast";

const css = readFileSync(join(__dirname, "../app/globals.css"), "utf8");

/** A hex value declared in globals.css, so the test checks what ships. */
function declared(name: string): string {
  const match = css.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6});`));
  if (!match) throw new Error(`${name} is not a hex value in globals.css`);
  return match[1];
}

const TEXT = 4.5;
// Large text and graphics (WCAG 1.4.3, 1.4.11).
const LARGE = 3;

describe("the site's own colours", () => {
  it.each([
    ["--site-ink", "--site-paper", TEXT],
    ["--site-red-text", "--site-paper", TEXT],
    ["--site-red-deep", "--site-paper", TEXT],
    ["--site-paper", "--site-blue", TEXT],
    ["--site-ink", "--site-yellow", TEXT],
    ["--site-paper", "--site-ink", TEXT],
    ["--site-ink", "--site-red", TEXT],
    // The pages by night, and the tool pages' sections.
    ["--site-ink", "--site-pale", TEXT],
    ["--site-red-deep", "--site-pale", TEXT],
    ["--site-paper", "--site-green", TEXT],
    ["--site-blue", "--site-paper", TEXT],
    // Lines and bars in their charts.
    ["--site-blue", "--site-pale", LARGE],
    ["--site-red-text", "--site-pale", LARGE],
    ["--site-yellow", "--site-ink", LARGE],
    ["--site-red", "--site-ink", LARGE],
    // Underlines on hover and on the current page.
    ["--site-red", "--site-paper", LARGE],
    ["--site-yellow", "--site-blue", LARGE],
    // Only the name crosses the sun, which is a white moon by night.
    ["--site-red-text", "--site-yellow", LARGE],
  ])("%s on %s", (text, ground, minimum) => {
    expect(contrastRatio(declared(text), declared(ground))).toBeGreaterThanOrEqual(minimum);
  });
});

describe("the terminal", () => {
  it("text in the terminal", () => {
    const ground = declared("--color-terminal-bg");
    expect(contrastRatio(declared("--color-terminal-fg"), ground)).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(declared("--color-terminal-accent"), ground)).toBeGreaterThanOrEqual(TEXT);
  });
});
