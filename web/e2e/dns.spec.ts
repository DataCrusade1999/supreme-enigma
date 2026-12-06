import { test, expect } from "@playwright/test";
import { signIn } from "./session";

test("the owner sees the DNS dashboard with the sample hostname and a chart", async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  await page.goto("/tools/dns");

  await expect(page.getByText("exampleexample0000.dns.ashutosh-pandey.com")).toBeVisible();
  await expect(page.getByRole("img", { name: "Queries and blocked, last 24 hours" })).toBeVisible();

  const week = page.getByRole("button", { name: "7 days" });
  await expect(week).toHaveAttribute("aria-pressed", "false");
  await week.click();
  await expect(week).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("img", { name: "Queries and blocked, last 7 days" })).toBeVisible();
});

test("the dashboard fits a phone screen", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, baseURL!);
  await page.goto("/tools/dns");
  await expect(page.getByRole("img", { name: "Queries and blocked, last 24 hours" })).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("/tools lists DNS", async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  await page.goto("/tools");
  await expect(page.locator('a[href="/tools/dns"]')).toBeVisible();
});

test("a friend is sent to Access denied", async ({ page, baseURL }) => {
  await signIn(page, baseURL!, "friends");
  await page.goto("/tools/dns");
  await expect(page).toHaveURL(/\/access-denied\?reason=forbidden&tool=dns&action=vpn%3Amanage$/);
});
