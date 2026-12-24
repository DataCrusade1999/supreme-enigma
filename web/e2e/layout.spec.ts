import { test, expect } from "@playwright/test";
import { signIn } from "./session";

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

const TOOL_PATHS = [
  "/access-denied",
  "/tools",
  "/tools/dns",
  "/tools/vpn",
  "/tools/news-desk",
  "/tools/money-planner",
  "/tools/bgm-looper",
  "/tools/access-admin",
  "/tools/resume-admin",
  "/tools/resume-admin/preview/none",
  "/tools/newsletter-admin",
];

for (const width of [390, 1280]) {
  for (const [colorScheme, colour] of [["light", "rgb(255, 255, 255)"], ["dark", "rgb(26, 11, 224)"]] as const) {
    test(`the header has its colour and stays put on every page, ${colorScheme} at ${width}px`, async ({ page, baseURL }) => {
      test.slow();
      await page.emulateMedia({ colorScheme });
      // Low enough that every page scrolls.
      await page.setViewportSize({ width, height: 400 });
      for (const path of [...PATHS, ...TOOL_PATHS]) {
        if (path === TOOL_PATHS[0]) await signIn(page, baseURL!);
        await page.goto(path);
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        expect(await page.evaluate(() => window.scrollY), path).toBeGreaterThan(0);
        const header = page.locator(".site-header");
        const atTheDoor = path === "/login" || path === "/access-denied";
        const expected = atTheDoor && colorScheme === "dark" ? "rgb(221, 225, 255)" : colour;
        await expect(header, path).toHaveCSS("background-color", expected);
        await expect(header, path).toBeInViewport({ ratio: 1 });
        expect(await header.evaluate((el) => el.getBoundingClientRect().top), path).toBe(0);
      }
    });
  }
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

for (const width of [390, 1280]) {
  test(`the light from the open door carries on across the header, in line with the page's, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await page.goto("/access-denied");
    await expect(page.locator(".tool-header-light")).toBeHidden();
    await page.goto("/login");
    await expect(page.locator(".tool-header-light")).toBeVisible();
    const doorways = () =>
      page.locator(".tool-light").evaluateAll((lights) =>
        lights.map((light) => light.getBoundingClientRect().top + parseFloat(getComputedStyle(light).getPropertyValue("--y"))),
      );
    for (const y of [0, 100]) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await expect.poll(async () => {
        const [header, door] = await doorways();
        return Math.abs(header - door);
      }).toBeLessThan(1);
    }
  });
}

const INNER_PATHS = ["/projects", "/projects/this-website", "/projects/private-network", "/about", "/contact", "/resume", "/newsletter", "/newsletter/second-issue", "/blog", "/blog/everything-a-post-can-hold"];

for (const width of [390, 899, 900, 1440]) {
  test(`every inner page opens beside a drawing and is coloured down to the footer, at ${width}px`, async ({ page }) => {
    // Tall enough that a short page would leave a gap above the footer.
    await page.setViewportSize({ width, height: 1400 });
    for (const path of INNER_PATHS) {
      await page.goto(path);
      const found = await page.evaluate(() => {
        const box = (selector: string) => {
          const { left, right, top, bottom } = document.querySelector(selector)!.getBoundingClientRect();
          return { left, right, top, bottom };
        };
        const top = document.querySelector(".page-top")!;
        return {
          window: document.documentElement.clientWidth,
          top: box(".page-top"),
          words: box(".page-words"),
          drawing: box(".page-drawing > svg:not(.bottle-sun)"),
          sea: parseFloat(getComputedStyle(top, "::after").height),
          last: box(".page-bands > :last-child"),
          header: box(".site-header"),
          footer: box(".site-footer"),
        };
      });
      expect([found.top.left, found.top.right], path).toEqual([0, found.window]);
      expect(Math.abs(found.top.top - found.header.bottom), path).toBeLessThan(1);
      expect(Math.abs(found.last.bottom - found.footer.top), path).toBeLessThan(1);
      // On the quay, or in the water.
      const waterline = found.top.bottom - found.sea;
      expect(found.drawing.bottom, path).toBeGreaterThanOrEqual(waterline - 1);
      expect(found.drawing.top, path).toBeLessThan(waterline - 80);
      // Beside the words or under them, never behind them.
      if (width >= 900) expect(found.drawing.left, path).toBeGreaterThanOrEqual(found.words.right);
      else expect(found.drawing.top, path).toBeGreaterThanOrEqual(found.words.bottom - 1);
    }
  });
}

test("the home page ends in the sea, right above the footer", async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    // As the page is with no posts: the sample ones stand where the bottle floats.
    await page.goto("/newsletter");
    const drawing = await page.locator(".page-drawing").evaluate((el) => el.outerHTML);
    await page.goto("/");
    await page.locator(".band-sheet").evaluate((band, html) => {
      band.classList.add("shore");
      band.firstElementChild!.remove();
      band.insertAdjacentHTML("beforeend", html);
    }, drawing);
    const [shore, bottle, footer] = await Promise.all(
      [".shore", ".shore .bottle", ".site-footer"].map((selector) => page.locator(selector).boundingBox()),
    );
    expect(Math.abs(shore!.y + shore!.height - footer!.y), `at ${width}px`).toBeLessThan(1);
    expect(bottle!.y, `at ${width}px`).toBeGreaterThan(shore!.y);
    expect(bottle!.y + bottle!.height, `at ${width}px`).toBeLessThanOrEqual(footer!.y);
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
