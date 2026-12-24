import { useEffect } from "react";
import type { Decorator } from "@storybook/nextjs-vite";
import { setTheme } from "../lib/site/theme";

/**
 * Applies the theme the way the site does: setTheme writes `dark` and
 * `data-theme` on <html> and dispatches THEME_CHANGE_EVENT. Deliberately not @storybook/addon-themes —
 * its withThemeByClassName writes the class from a storybook/preview-api
 * useEffect, which fires after the story has rendered, so ThemeToggle's
 * mount-time read of the class would see the previous theme and nothing would
 * tell it to look again. This runs as a parent effect (after the toggle's own
 * mount effect) and the event is what brings the toggle back in sync.
 */
export function SiteTheme({
  theme,
  children,
}: {
  theme: "light" | "dark";
  children: React.ReactNode;
}) {
  useEffect(() => {
    setTheme(theme);
  }, [theme]);

  return <>{children}</>;
}

export const withSiteTheme: Decorator = (Story, context) => (
  <SiteTheme theme={context.globals.theme === "light" ? "light" : "dark"}>
    <Story />
  </SiteTheme>
);
