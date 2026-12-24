import { describe, expect, it, vi } from "vitest";
import { setTheme, THEME_CHANGE_EVENT } from "./theme";

describe("setTheme", () => {
  it.each(["light", "dark"] as const)("writes %s to the page and saves it", (theme) => {
    const changed = vi.fn();
    window.addEventListener(THEME_CHANGE_EVENT, changed);
    setTheme(theme);
    window.removeEventListener(THEME_CHANGE_EVENT, changed);

    const html = document.documentElement;
    expect(html.classList.contains("dark")).toBe(theme === "dark");
    expect(html.getAttribute("data-theme")).toBe(theme);
    expect(localStorage.getItem("theme")).toBe(theme);
    expect(changed).toHaveBeenCalledOnce();
  });
});
