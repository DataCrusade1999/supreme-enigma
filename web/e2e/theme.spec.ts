import { test, expect, type Page } from "@playwright/test";

async function expectTheme(page: Page, theme: "light" | "dark") {
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", theme);
  if (theme === "dark") await expect(html).toHaveClass(/\bdark\b/);
  else await expect(html).not.toHaveClass(/\bdark\b/);
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`on a device set to ${colorScheme}`, () => {
    test.use({ colorScheme });
    const other = colorScheme === "light" ? "dark" : "light";

    test("a first visit follows the device, and a saved choice wins after that", async ({
      page,
    }) => {
      await page.goto("/");
      await expectTheme(page, colorScheme);

      // The toggle is an icon button: its accessible name is the mode the
      // click will produce, not the current one.
      await page
        .getByRole("button", { name: `Switch to ${other} mode`, exact: true })
        .click();
      await expectTheme(page, other);
      await expect(
        page.getByRole("button", { name: `Switch to ${colorScheme} mode`, exact: true }),
      ).toBeVisible();

      await page.getByRole("link", { name: "About" }).click();
      await expect(page).toHaveURL("/about");
      await expectTheme(page, other);

      await page.reload();
      await expectTheme(page, other);
    });
  });
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false, colorScheme: "light" });

  test("the page is all dark, not a mix", async ({ page }) => {
    await page.goto("/");
    await expectTheme(page, "dark");
  });
});
