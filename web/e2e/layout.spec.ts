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
  "/no-such-page",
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

for (const width of [390, 1280]) {
  test(`the links stay at the top while the page scrolls, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/", "/projects/this-website"]) {
      await page.goto(path);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expect(page.getByRole("navigation", { name: "Primary" })).toBeInViewport({ ratio: 1 });
    }
  });
}

test("the first screen holds the whole harbour on any desktop", async ({ page }) => {
  for (const [width, height] of [[1280, 620], [1366, 650], [1440, 789], [1920, 950], [2560, 1300]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const bottom = await page.locator(".hero").evaluate((hero) => hero.getBoundingClientRect().bottom);
    expect(bottom, `at ${width}x${height}`).toBeLessThanOrEqual(height);
  }
});

test("the paper reaches the bottom of the sign-in pages on a low window", async ({ page }) => {
  await page.setViewportSize({ width: 1536, height: 726 });
  for (const path of ["/login", "/login?error=failed", "/access-denied", "/access-requested"]) {
    await page.goto(path);
    const { paper, bottom } = await page.evaluate(() => ({
      paper: document.querySelector(".paper")!.getBoundingClientRect().bottom,
      bottom: document.documentElement.scrollHeight,
    }));
    expect(paper, path).toBeGreaterThanOrEqual(bottom);
  }
});

test("the header's rule waits for the page to scroll", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  const rule = () =>
    page.locator(".site-header").evaluate((header) => getComputedStyle(header, "::after").opacity);
  await page.goto("/contact");
  expect(await rule()).toBe("0");
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto("/");
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect.poll(rule).toBe("1");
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
