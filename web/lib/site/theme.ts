// web/lib/site/theme.ts
// Single place that writes the theme to the DOM + localStorage, so every
// caller (the command bar's `theme` command, the ThemeToggle button) stays in
// sync.
export function setTheme(theme: "dark" | "light") {
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem("theme", theme);
  } catch {
    // Storage is blocked: the choice lasts until the page is reloaded.
  }
}
