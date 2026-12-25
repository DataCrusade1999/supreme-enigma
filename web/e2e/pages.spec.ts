import { test, expect } from "@playwright/test";

const PAGES = [
  { path: "/", heading: "Ashutosh Pandey" },
  { path: "/about", heading: "About" },
  { path: "/projects", heading: "Projects" },
  { path: "/projects/this-website", heading: "This website" },
  { path: "/projects/riso-tape", heading: "riso-tape" },
  { path: "/projects/private-network", heading: "Private network" },
  { path: "/projects/bgm-looper", heading: "BGM Looper" },
  { path: "/resume", heading: "Resume" },
  { path: "/contact", heading: "Contact" },
  { path: "/blog", heading: "Blog" },
  { path: "/blog/everything-a-post-can-hold", heading: "Everything a post can hold" },
  { path: "/newsletter", heading: "Newsletter" },
  { path: "/newsletter/second-issue", heading: "The second issue" },
  { path: "/login", heading: "Sign in" },
];

for (const { path, heading } of PAGES) {
  test(`${path} loads and shows its heading and title`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveTitle(path === "/" ? heading : `${heading} · Ashutosh Pandey`);
    await expect(
      page.getByRole("heading", { level: 1, name: heading }),
    ).toBeVisible();
  });
}

test("a shared link gets a picture and the page's own title and address", async ({ page, request }) => {
  await page.goto("/projects/riso-tape");
  const meta = (name: string) => page.locator(`meta[property="${name}"], meta[name="${name}"]`).getAttribute("content");
  const address = "https://ashutosh-pandey.com/projects/riso-tape";
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", address);
  expect(await meta("og:url")).toBe(address);
  expect(await meta("og:title")).toBe("riso-tape · Ashutosh Pandey");
  expect(await meta("og:description")).toBe(await meta("description"));
  expect(await meta("twitter:card")).toBe("summary_large_image");
  expect(await meta("og:image:width")).toBe("1200");
  expect(await meta("og:image:alt")).toContain("harbour");

  const image = new URL((await meta("og:image"))!);
  const response = await request.get(image.pathname + image.search);
  expect(response.headers()["content-type"]).toBe("image/jpeg");
  // WhatsApp shows no picture for a large file.
  expect((await response.body()).length).toBeLessThan(300_000);
});

test("search engines are told whose site it is and what a post is", async ({ page }) => {
  const data = async () => JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  await page.goto("/");
  expect(await data()).toMatchObject({ "@type": "WebSite", author: { "@type": "Person", name: "Ashutosh Pandey" } });
  await page.goto("/blog/everything-a-post-can-hold");
  expect(await data()).toMatchObject({
    "@type": "BlogPosting",
    headline: "Everything a post can hold",
    datePublished: "2026-12-24",
    author: { "@type": "Person", name: "Ashutosh Pandey" },
  });
});

for (const path of ["/no-such-page", "/projects/no-such-project"]) {
  test(`${path} answers 404 with the menu and a way home`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response!.status()).toBe(404);
    await expect(page).toHaveTitle("Page not found · Ashutosh Pandey");
    await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(1);
    await page.getByRole("link", { name: "Go to the home page" }).click();
    await expect(page).toHaveURL("/");
  });
}

test("the head links an SVG favicon and a PNG apple-touch icon that both serve", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const icon = await page.locator('link[rel="icon"][type="image/svg+xml"]').getAttribute("href");
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");

  const svg = await request.get(icon!);
  expect(svg.ok()).toBe(true);
  expect(svg.headers()["content-type"]).toContain("image/svg+xml");
  // A browser draws nothing for an SVG that isn't well-formed XML, and the
  // PNG below is rendered from the same file.
  const parseError = await page.evaluate(
    (text) =>
      new DOMParser()
        .parseFromString(text, "image/svg+xml")
        .querySelector("parsererror")?.textContent ?? null,
    await svg.text(),
  );
  expect(parseError).toBeNull();

  const png = await request.get(apple!);
  expect(png.ok()).toBe(true);
  expect(png.headers()["content-type"]).toContain("image/png");
});

// The gate has no SiteHeader, so ⌘K is its only nav — including from the
// Sign in link, which is the first thing a visitor reaches there.
test("the command bar opens on the gate, even from the Sign in link", async ({
  page,
}) => {
  await page.goto("/login");
  const dialog = page.getByRole("dialog", { name: "Command bar" });

  // goto can resolve before the ⌘K listener exists — it's attached in a useEffect
  // after hydration, and the keydown lands on <body>, outside React's root, so
  // a press in that gap isn't replayed the way a click on the tree would be.
  // It's simply lost, and a single press then waits out the full timeout on a
  // dialog that can never open. Retry until the listener is there.
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.getByRole("link", { name: "Sign in" }).focus();
  await page.keyboard.press("ControlOrMeta+k");
  await expect(dialog).toBeVisible();
});

// The login page moved out from under the looper. A stale link to the old path
// has to end at the gate with ?next pointing at the tool — not at a 404, and
// not at the tool itself.
test("the old login path redirects to the gate, aimed back at the tool", async ({
  page,
}) => {
  await page.goto("/tools/bgm-looper/login");
  await expect(page).toHaveURL(/\/login\?next=\/tools\/bgm-looper$/);
  await expect(page.getByText("BGM Looper")).toBeVisible();
});
