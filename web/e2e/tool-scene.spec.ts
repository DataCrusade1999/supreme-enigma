import { test, expect } from "@playwright/test";
import { asDesktop, loseWebGL, watchFor3D } from "./desktop";
import { signIn } from "./session";

test("a phone gets the pictures, and never downloads the 3D", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "no-preference",
  });
  const page = await context.newPage();
  await asDesktop(page);
  const scripts = await watchFor3D(page);
  await page.goto("/login", { waitUntil: "load" });
  // The scene is asked for within 3 seconds of loading, if at all.
  await page.waitForTimeout(4000);
  expect(scripts).toEqual([]);
  await expect(page.locator(".tool-door")).toHaveCSS("background-image", /door-ajar/);
  await context.close();
});

test.describe("on a desktop", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" }, viewport: { width: 1280, height: 900 } });
  // Drawn without a graphics card on CI.
  test.slow();

  test("the door is 3D, and its picture returns when WebGL is lost", async ({ page }) => {
    await asDesktop(page);
    await page.goto("/login");
    const door = page.locator(".tool-door");
    await expect(door.locator("[data-on]")).toBeAttached({ timeout: 30_000 });
    await expect(door).toHaveCSS("background-image", "none");
    await expect(door.locator("canvas")).toBeVisible();

    await loseWebGL(page);
    await expect(door).toHaveCSS("background-image", /door-ajar/);
    await expect(door.locator("canvas")).toHaveCount(0);
  });

  test("the row of tools is 3D, and leaves with a narrow window", async ({ page, baseURL }) => {
    await asDesktop(page);
    await signIn(page, baseURL!);
    await page.goto("/tools");
    const row = page.locator(".tool-row");
    await expect(row.locator("[data-on]")).toBeAttached({ timeout: 30_000 });
    await expect(row.locator(".tool-still").first()).toHaveCSS("background-image", "none");
    await page.setViewportSize({ width: 800, height: 900 });
    await expect(row.locator("canvas")).toHaveCount(0);
  });
});
