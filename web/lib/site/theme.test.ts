import { describe, expect, it, vi } from "vitest";
import { setTheme } from "./theme";

describe("setTheme", () => {
  it.each(["light", "dark"] as const)("writes %s to the page and saves it", (theme) => {
    setTheme(theme);

    const html = document.documentElement;
    expect(html.classList.contains("dark")).toBe(theme === "dark");
    expect(html.getAttribute("data-theme")).toBe(theme);
    expect(localStorage.getItem("theme")).toBe(theme);
  });

  it("still switches when storage is blocked", () => {
    setTheme("dark");
    vi.stubGlobal("localStorage", {
      setItem: () => {
        throw new Error("blocked");
      },
    });
    expect(() => setTheme("light")).not.toThrow();
    vi.unstubAllGlobals();

    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });
});
