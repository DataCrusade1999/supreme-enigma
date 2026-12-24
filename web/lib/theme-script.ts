// Inline in <head> so the theme is set before first paint: a saved choice, or
// else the device's setting. `.dark` drives the site's own CSS and `data-theme`
// riso-tape's; lib/site/theme.ts writes the same two. lib/csp.ts allows this
// script on the /tools pages by hash, so any change to this text changes the
// hash with it.
export const THEME_INIT_SCRIPT = `
(function () {
  var stored = null;
  try {
    stored = localStorage.getItem("theme");
  } catch (e) {}
  var dark =
    stored === "light" || stored === "dark"
      ? stored === "dark"
      : matchMedia("(prefers-color-scheme: dark)").matches;
  var html = document.documentElement;
  html.classList.toggle("dark", dark);
  html.setAttribute("data-theme", dark ? "dark" : "light");
})();
`;
