import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SIGN_IN_NOTE, THEME_INIT_SCRIPT } from "./theme-script";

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

describe("the note that opens the door", () => {
  function arrive(path: string, note?: number) {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("location", { pathname: path });
    sessionStorage.clear();
    if (note !== undefined) sessionStorage.setItem(SIGN_IN_NOTE, String(note));
    delete document.documentElement.dataset.arrived;
    new Function(THEME_INIT_SCRIPT)();
    return {
      opened: "arrived" in document.documentElement.dataset,
      left: sessionStorage.getItem(SIGN_IN_NOTE) !== null,
    };
  }
  afterEach(() => vi.unstubAllGlobals());

  it("opens it once, on the first tool page", () => {
    expect(arrive("/tools/dns", Date.now() - 5000)).toEqual({ opened: true, left: false });
    expect(arrive("/tools", Date.now())).toEqual({ opened: true, left: false });
  });

  it("does nothing without a note, or with an old one", () => {
    expect(arrive("/tools")).toEqual({ opened: false, left: false });
    expect(arrive("/tools", Date.now() - 11 * 60_000)).toEqual({ opened: false, left: false });
  });

  it("drops the note on any other page, so no later visit opens the door", () => {
    expect(arrive("/login", Date.now())).toEqual({ opened: false, left: false });
    expect(arrive("/toolsmith", Date.now())).toEqual({ opened: false, left: false });
  });
});
