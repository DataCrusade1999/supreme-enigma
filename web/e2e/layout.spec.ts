import { test, expect } from "@playwright/test";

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
  "/newsletter",
  "/login",
];

// Each of riso-tape's breakpoints (600, 900, 1120), where its layout is
// tightest, and the last width before `md`.
const WIDTHS = [320, 390, 600, 768, 899, 900, 1120, 1440, 1920];

test("a link inside a sentence is underlined", async ({ page }) => {
  await page.goto("/access-denied");
  await expect(page.getByRole("main").locator('a[href^="mailto:"]')).toHaveCSS(
    "text-decoration-line",
    "underline",
  );
});

for (const path of PATHS) {
  test(`${path} never scrolls sideways`, async ({ page }) => {
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `at ${width}px`).toBeLessThanOrEqual(0);
    }
  });
}
