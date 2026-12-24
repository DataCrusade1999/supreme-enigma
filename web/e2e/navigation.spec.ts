import { test, expect } from "@playwright/test";

test("a page inside a section shows which section it is in", async ({ page }) => {
  await page.goto("/projects/riso-tape");
  const nav = page.getByRole("navigation", { name: "Primary" });
  const thickness = (name: string) =>
    nav
      .getByRole("link", { name })
      .evaluate((link) => parseFloat(getComputedStyle(link).textDecorationThickness));
  expect(await thickness("Projects")).toBeGreaterThan(await thickness("Blog"));
});

test("header nav links navigate between pages", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Primary" });

  await nav.getByRole("link", { name: "About" }).click();
  await expect(page).toHaveURL("/about");
  await expect(
    page.getByRole("heading", { level: 1, name: "About" }),
  ).toBeVisible();

  await nav.getByRole("link", { name: "Projects" }).click();
  await expect(page).toHaveURL("/projects");
  await expect(
    page.getByRole("heading", { level: 1, name: "Projects" }),
  ).toBeVisible();

  await page
    .getByRole("main")
    .getByRole("link", { name: "BGM Looper" })
    .click();
  await expect(page).toHaveURL("/projects/bgm-looper");
  await expect(
    page.getByRole("heading", { level: 1, name: "BGM Looper" }),
  ).toBeVisible();

  await nav.getByRole("link", { name: "Blog" }).click();
  await expect(page).toHaveURL("/blog");
  await expect(
    page.getByRole("heading", { level: 1, name: "Blog" }),
  ).toBeVisible();

  await nav.getByRole("link", { name: "Newsletter" }).click();
  await expect(page).toHaveURL("/newsletter");
  await expect(
    page.getByRole("heading", { level: 1, name: "Newsletter" }),
  ).toBeVisible();
});
