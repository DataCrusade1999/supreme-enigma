import { useEffect } from "react";
import type { Decorator } from "@storybook/nextjs-vite";
import { setTheme } from "../lib/site/theme";

/**
 * Applies the theme the way the site does: setTheme writes `dark` and
 * `data-theme` on <html>. Not @storybook/addon-themes, which writes only one
 * of the two.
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
