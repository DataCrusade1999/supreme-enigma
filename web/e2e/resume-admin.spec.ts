import { test, expect } from "@playwright/test";
import { signIn } from "./session";

test("the resume admin page is behind the login gate", async ({ page }) => {
  await page.goto("/tools/resume-admin");
  await expect(page).toHaveURL(/\/login\?next=\/tools\/resume-admin/);
});

test("the gate names the resume admin as the destination", async ({ page }) => {
  await page.goto("/tools/resume-admin");
  await expect(page.getByText("Resume admin")).toBeVisible();
});

test("the resume API returns 401 rather than a redirect", async ({ request }) => {
  // proxy.ts returns a JSON 401 for /api/*, so a fetch from the page gets a
  // parseable error instead of the login page's HTML.
  const res = await request.post("/api/resume/extract", { data: { draftId: "abc" } });
  expect(res.status()).toBe(401);
});

test("signed in, the admin page offers a PDF picker", async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  await page.goto("/tools/resume-admin");

  await expect(page).toHaveURL(/\/tools\/resume-admin/);
  await expect(page.locator('input[type="file"]')).toHaveAttribute(
    "accept",
    "application/pdf",
  );
});

test("the tool pages and the draft preview name themselves in the tab", async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  for (const [path, title] of [
    ["/tools", "Tools"],
    ["/tools/resume-admin", "Resume admin"],
    ["/tools/resume-admin/preview/no-such-draft", "Resume preview"],
  ]) {
    await page.goto(path);
    await expect(page, path).toHaveTitle(`${title} · Ashutosh Pandey`);
  }
});
