"use client";

import { Button } from "@datacrusade1999/riso-tape/react";
import { setTheme } from "../../lib/site/theme";

// Named after the mode the click will bring, not the current one. Both words
// are in the server's HTML and CSS shows one from the class on <html>, which
// is set before first paint, so the label never flips on load.
export function ThemeToggle() {
  return (
    <Button
      onClick={() =>
        setTheme(document.documentElement.classList.contains("dark") ? "light" : "dark")
      }
    >
      <span className="sr-only">Switch to </span>
      <span className="theme-dark-only">Day</span>
      <span className="theme-light-only">Night</span>
      <span className="sr-only"> mode</span>
    </Button>
  );
}
