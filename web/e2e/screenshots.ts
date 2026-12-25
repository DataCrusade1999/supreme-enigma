import { test } from "@playwright/test";
import { signIn } from "./session";
import { PAGES } from "./warm-up";

// npx playwright test -c playwright.screenshots.config.ts
// Saves screenshots/<page>-day.png and <page>-night.png. The pages hold sample
// data only, so the pictures can be public.
for (const [name, colorScheme] of [["day", "light"], ["night", "dark"]] as const) {
  test.describe(name, () => {
    test.use({ colorScheme });

    for (const path of [...PAGES, "/no-such-page"]) {
      test(path, async ({ page, baseURL }) => {
        if (path.startsWith("/tools")) await signIn(page, baseURL!);
        await page.goto(path, { waitUntil: "networkidle" });
        const file = path === "/" ? "home" : path.slice(1).replaceAll("/", "-");
        await page.screenshot({ path: `screenshots/${file}-${name}.png`, fullPage: true });
      });
    }
  });
}
