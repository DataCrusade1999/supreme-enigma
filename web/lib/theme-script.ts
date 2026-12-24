/** Where "Sign in" leaves the time it was pressed, for the script below. */
export const SIGN_IN_NOTE = "signing-in";

// Inline in <head> so the theme is set before first paint: a saved choice, or
// else the device's setting. `.dark` drives the site's own CSS and `data-theme`
// riso-tape's; lib/site/theme.ts writes the same two. lib/csp.ts allows this
// script on the /tools pages by hash, so any change to this text changes the
// hash with it.
//
// It also marks <html> when this is the first tool page after pressing "Sign
// in", for components/tools/DoorOpening.tsx. Any later and the page would show
// before the door does.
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
  try {
    if (/^\\/tools(\\/|$)/.test(location.pathname)) {
      var note = sessionStorage.getItem("${SIGN_IN_NOTE}");
      sessionStorage.removeItem("${SIGN_IN_NOTE}");
      if (note && Date.now() - note < 600000) html.setAttribute("data-arrived", "");
    }
  } catch (e) {}
})();
`;
