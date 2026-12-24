import { test, expect } from "@playwright/test";

const PATHS = [
  "/",
  "/about",
  "/projects",
  "/projects/bgm-looper",
  "/resume",
  "/contact",
  "/blog",
  "/newsletter",
  "/login",
];

// 899 is the last width before riso-tape's `md`.
const WIDTHS = [320, 390, 768, 899, 1440, 1920];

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
