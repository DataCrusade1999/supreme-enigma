import { test, expect } from "@playwright/test";
import { signIn } from "./session";

test("the News Desk is gated, reachable from the hub, and renders without storage", async ({ page, baseURL }) => {
  await page.goto("/tools/news-desk");
  await expect(page).toHaveURL(/\/login\?next=\/tools\/news-desk/);

  await signIn(page, baseURL!);
  await page.goto("/tools/news-desk");
  await expect(page).toHaveURL(/\/tools\/news-desk$/);

  await expect(page.getByRole("heading", { level: 1, name: "News Desk" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled();
});

test("the refresh route is behind the gate", async ({ request }) => {
  const res = await request.post("/api/news-desk/refresh", { maxRedirects: 0 });
  expect(res.status()).toBe(401);
});

test("the ask and pin routes are behind the gate", async ({ request }) => {
  for (const [method, url] of [
    ["post", "/api/news-desk/ask"],
    ["post", "/api/news-desk/indicators"],
    ["delete", "/api/news-desk/indicators/pin-000000000000"],
  ] as const) {
    const res = await request[method](url, { maxRedirects: 0 });
    expect(res.status(), `${method} ${url}`).toBe(401);
  }
});

test("the chat panel opens and closes", async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  await page.goto("/tools/news-desk");
  await page.getByRole("button", { name: "Ask MoSPI" }).click();
  await expect(page.getByRole("textbox", { name: "Question" })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("textbox", { name: "Question" })).toBeHidden();
});

test("the News Desk fits a phone screen without scrolling sideways", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, baseURL!);
  await page.goto("/tools/news-desk");
  await expect(page.getByRole("heading", { level: 1, name: "News Desk" })).toBeVisible();

  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(390);
});

test("the indicators are beside the headlines on a wide screen and above them on a phone", async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/tools/news-desk");
  const indicators = page.locator("aside");
  const headlines = page.getByText(/Storage is not configured here/);
  await expect(headlines).toBeVisible();

  const box = async (l: typeof headlines) => (await l.boundingBox())!;
  expect((await box(indicators)).x).toBeGreaterThan((await box(headlines)).x + (await box(headlines)).width);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await box(indicators)).y + (await box(indicators)).height).toBeLessThan(
    (await box(headlines)).y,
  );
});
