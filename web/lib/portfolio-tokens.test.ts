import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tokens } from "@datacrusade1999/riso-tape/tokens";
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
    ["--site-paper", "--site-green", TEXT],
    ["--site-ink", "--site-red", TEXT],
    // Only the name crosses the sun.
    ["--site-paper", "--site-red", LARGE],
    ["--site-red-text", "--site-yellow", LARGE],
  ])("%s on %s", (text, ground, minimum) => {
    expect(contrastRatio(declared(text), declared(ground))).toBeGreaterThanOrEqual(minimum);
  });
});

describe("the old names, on riso-tape's colours", () => {
  const { light, dark } = tokens.color;

  it.each([
    ["light", light, declared("--site-red-deep")],
    ["dark", dark, declared("--site-error-text")],
  ])("%s: text, muted, accent and error text on the page and raised surfaces", (_, mode, error) => {
    for (const ground of [mode.surface.page, mode.surface.raised]) {
      for (const text of [mode.text.primary, mode.text.secondary, mode.link.default, error]) {
        expect(contrastRatio(text, ground)).toBeGreaterThanOrEqual(TEXT);
      }
    }
  });

  it("text in the terminal", () => {
    const ground = declared("--color-terminal-bg");
    expect(contrastRatio(declared("--color-terminal-fg"), ground)).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(declared("--color-terminal-accent"), ground)).toBeGreaterThanOrEqual(TEXT);
  });
});

it("keeps none of the old palette or fonts", () => {
  expect(css).not.toMatch(/#146b64|#5ec8c0|#eceae5|#131311|instrument|plex/i);
});
