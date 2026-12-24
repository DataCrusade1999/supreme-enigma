import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_INIT_SCRIPT } from "./theme-script";

function run({ deviceDark, saved }: { deviceDark: boolean; saved?: string | Error }) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(prefers-color-scheme: dark)" && deviceDark,
  }));
  vi.stubGlobal("localStorage", {
    getItem: () => {
      if (saved instanceof Error) throw saved;
      return saved ?? null;
    },
  });
  new Function(THEME_INIT_SCRIPT)();
  const html = document.documentElement;
  return { dark: html.classList.contains("dark"), attribute: html.getAttribute("data-theme") };
}

const DARK = { dark: true, attribute: "dark" };
const LIGHT = { dark: false, attribute: "light" };

describe("the theme script in <head>", () => {
  // What the server sends, before the script runs.
  beforeEach(() => {
    document.documentElement.className = "dark";
    document.documentElement.setAttribute("data-theme", "dark");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("follows the device on a first visit", () => {
    expect(run({ deviceDark: true })).toEqual(DARK);
    expect(run({ deviceDark: false })).toEqual(LIGHT);
  });

  it("lets a saved choice win over the device", () => {
    expect(run({ deviceDark: true, saved: "light" })).toEqual(LIGHT);
    expect(run({ deviceDark: false, saved: "dark" })).toEqual(DARK);
  });

  it("ignores a saved value that is not a theme", () => {
    expect(run({ deviceDark: false, saved: "purple" })).toEqual(LIGHT);
  });

  it("follows the device when storage is blocked", () => {
    expect(run({ deviceDark: false, saved: new Error("blocked") })).toEqual(LIGHT);
    expect(run({ deviceDark: true, saved: new Error("blocked") })).toEqual(DARK);
  });
});
