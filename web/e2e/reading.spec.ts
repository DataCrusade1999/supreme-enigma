import { expect, test } from "@playwright/test";

const POST = "/blog/everything-a-post-can-hold";

test("a post becomes the elements its Markdown says", async ({ page }) => {
  await page.goto(POST);
  const post = page.getByRole("article");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(post.getByRole("heading", { level: 2, name: "A heading that thinks it is the title" })).toBeVisible();
  await expect(post.getByRole("heading", { level: 5 })).toHaveCSS("font-weight", "800");
  await expect(post.getByRole("cell", { name: "stage.example.com" })).toBeAttached();
  await expect(post.locator("del")).toHaveText("struck-out ones");
  await expect(post.getByRole("img", { name: "A yellow rectangle" })).toBeVisible();
});

test("on a phone, code and a table scroll by themselves and from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(POST);
  for (const selector of [".prose pre", ".prose-table"]) {
    const box = page.locator(selector);
    expect(await box.evaluate((el) => el.scrollWidth > el.clientWidth), selector).toBe(true);
    // Pressed until it moves: the browser drops keys while the page is starting.
    await expect(async () => {
      await box.focus();
      await page.keyboard.press("ArrowRight");
      expect(await box.evaluate((el) => el.scrollLeft), selector).toBeGreaterThan(0);
    }).toPass();
  }
});

test("the list leads to a post, and the post to its neighbours and back", async ({ page }) => {
  await page.goto("/blog");
  await page.getByRole("link", { name: "Everything a post can hold" }).click();
  await expect(page).toHaveURL(POST);
  await expect(page.getByRole("link", { name: "Blog", exact: true })).toHaveAttribute("aria-current", "true");
  await page.getByRole("link", { name: /^A title long enough/ }).click();
  await expect(page).toHaveURL("/blog/a-long-title");
  await page.getByRole("link", { name: "All posts" }).click();
  await expect(page).toHaveURL("/blog");
});
