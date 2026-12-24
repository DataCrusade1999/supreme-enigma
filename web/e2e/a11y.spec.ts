import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const PATHS = [
  "/",
  "/about",
  "/projects",
  "/projects/this-website",
  "/projects/riso-tape",
  "/projects/private-network",
  "/projects/bgm-looper",
  "/resume",
  "/contact",
  "/blog",
  "/blog/everything-a-post-can-hold",
  "/blog/a-long-title",
  "/newsletter",
  "/newsletter/second-issue",
  "/no-such-page",
  "/login",
];

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`${colorScheme} mode`, () => {
    test.use({ colorScheme });

    for (const path of PATHS) {
      test(`${path} has no automatically detectable accessibility violations`, async ({
        page,
      }) => {
        await page.goto(path);
        await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
        const results = await new AxeBuilder({ page }).analyze();
        expect(results.violations).toEqual([]);
      });
    }
  });
}
