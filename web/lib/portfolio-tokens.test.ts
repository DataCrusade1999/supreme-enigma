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

/** What an old name resolves to in one mode, followed through globals.css. */
function alias(name: string, mode: "light" | "dark"): string {
  const declarations = [...css.matchAll(new RegExp(`${name}:\\s*([^;]+);`, "g"))].map((m) => m[1]);
  // A name declared twice has its dark value second, in `:root.dark`.
  const value = (mode === "dark" ? (declarations[1] ?? declarations[0]) : declarations[0]) ?? "";
  if (value.startsWith("#")) return value;
  const variable = value.match(/^var\((--[\w-]+)\)$/)?.[1];
  if (!variable) throw new Error(`${name} is ${value || "missing"}`);
  if (!variable.startsWith("--rt-color-")) return alias(variable, mode);
  // "--rt-color-text-primary" is tokens.color[mode].text.primary.
  const [group, ...role] = variable.slice("--rt-color-".length).split("-");
  const roles = tokens.color[mode] as unknown as Record<string, Record<string, string>>;
  return roles[group][role.join("-")];
}

describe.each(["light", "dark"] as const)("the old names in %s mode", (mode) => {
  const grounds = ["--color-bg", "--color-surface"];

  it.each(["--color-fg", "--color-muted", "--color-accent", "--color-peak"])("%s as text", (name) => {
    for (const ground of grounds) {
      expect(contrastRatio(alias(name, mode), alias(ground, mode))).toBeGreaterThanOrEqual(TEXT);
    }
  });

  it("the heavy rule", () => {
    expect(
      contrastRatio(alias("--color-rule-heavy", mode), alias("--color-bg", mode)),
    ).toBeGreaterThanOrEqual(LARGE);
  });
});

describe("the terminal", () => {
  it("text in the terminal", () => {
    const ground = declared("--color-terminal-bg");
    expect(contrastRatio(declared("--color-terminal-fg"), ground)).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(declared("--color-terminal-accent"), ground)).toBeGreaterThanOrEqual(TEXT);
  });
});

it("keeps none of the old palette or fonts", () => {
  expect(css).not.toMatch(/#146b64|#5ec8c0|#eceae5|#131311|instrument|plex/i);
});
