import { test, expect, type Page } from "@playwright/test";
import { asDesktop, loseWebGL, watchFor3D } from "./desktop";

const SCENE = '.home[data-scene="on"]';
const shown = (page: Page) => page.locator(".stage-harbour .drawing");

test.describe("devices without the 3D harbour never download it", () => {
  const cases = {
    "a phone": { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    "a wide touch screen": { viewport: { width: 1280, height: 900 }, hasTouch: true, isMobile: true },
    "reduced motion": { contextOptions: { reducedMotion: "reduce" as const } },
  };
  for (const [name, options] of Object.entries(cases)) {
    test.describe(name, () => {
      test.use({ contextOptions: { reducedMotion: "no-preference" }, ...options });
      test("gets the drawings", async ({ page }) => {
        await asDesktop(page);
        const scripts = await watchFor3D(page);
        await page.goto("/", { waitUntil: "load" });
        // The scene is asked for within 3 seconds of loading, if at all.
        await page.waitForTimeout(4000);
        expect(scripts).toEqual([]);
        await expect(page.locator(SCENE)).toHaveCount(0);
        await expect(
          page.locator(name === "a phone" ? ".plot svg" : ".stage-harbour .drawing svg").first(),
        ).toBeVisible();
      });
    });
  }
});

test.describe("on a desktop", () => {
  test.use({
    contextOptions: { reducedMotion: "no-preference" },
    viewport: { width: 1280, height: 900 },
  });
  // Drawn without a graphics card on CI.
  test.slow();

  test.beforeEach(async ({ page }) => {
    await asDesktop(page);
    await page.goto("/");
    await expect(page.locator(SCENE)).toBeAttached({ timeout: 30_000 });
  });

  test("the harbour covers the drawings and moves nothing on the page", async ({ page }) => {
    await expect(shown(page)).toHaveCSS("opacity", "0");
    await expect(page.locator('[data-view="harbour"]')).toHaveCSS("opacity", "1");
    expect(await page.evaluate(() => (window as unknown as { shift: number }).shift)).toBeLessThan(0.05);
  });

  test("the drawings return when WebGL is lost", async ({ page }) => {
    await loseWebGL(page);
    await expect(page.locator(SCENE)).toHaveCount(0);
    await expect(shown(page)).toHaveCSS("opacity", "1");
  });

  test("the drawings stay when the graphics driver refuses the shaders", async ({ page }) => {
    await page.addInitScript(() => {
      const read = WebGL2RenderingContext.prototype.getProgramParameter;
      WebGL2RenderingContext.prototype.getProgramParameter = function (program, name) {
        if (name !== this.LINK_STATUS) return read.call(this, program, name);
        document.documentElement.dataset.refused = "yes";
        return false;
      };
    });
    await page.reload();
    await expect(page.locator("html[data-refused]")).toBeAttached({ timeout: 30_000 });
    await expect(page.locator(SCENE)).toHaveCount(0);
    await expect(shown(page)).toHaveCSS("opacity", "1");
  });

  test("a narrow window gets the drawings, and a wide one the harbour again", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 900 });
    await expect(page.locator(SCENE)).toHaveCount(0);
    await expect(page.locator(".plot svg").first()).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.locator(SCENE)).toBeAttached({ timeout: 30_000 });
  });
});
