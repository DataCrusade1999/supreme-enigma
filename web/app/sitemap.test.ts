// @vitest-environment node
import { readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { projects } from "../content/projects";
import sitemap from "./sitemap";

afterEach(() => vi.unstubAllEnvs());

const paths = async () => (await sitemap()).map(({ url }) => new URL(url).pathname);

/** The public pages without a [slug], read from the folders. */
const pages = readdirSync(path.join(__dirname, "(site)"), { recursive: true, encoding: "utf8" })
  .map((file) => file.split(path.sep).join("/"))
  .filter((file) => file.endsWith("page.tsx") && !file.includes("["))
  .map((file) => "/" + file.replace(/\/?page\.tsx$/, ""));

it("lists every public page, project, post and issue once, on the real address", async () => {
  vi.stubEnv("CONTENT_ROOT", "e2e/sample");
  const all = await sitemap();
  expect(all.every(({ url }) => new URL(url).origin === "https://ashutosh-pandey.com")).toBe(true);
  expect((await paths()).sort()).toEqual(
    [
      ...pages,
      ...projects.map(({ slug }) => `/projects/${slug}`),
      "/blog/a-long-title",
      "/blog/everything-a-post-can-hold",
      "/blog/no-date",
      "/newsletter/first-issue",
      "/newsletter/second-issue",
    ].sort(),
  );
});

it("dates a post, and leaves the date out when a post has none", async () => {
  vi.stubEnv("CONTENT_ROOT", "e2e/sample");
  const entry = async (slug: string) => (await sitemap()).find(({ url }) => url.endsWith(slug));
  expect((await entry("/a-long-title"))?.lastModified).toBe("2026-11-02");
  expect(await entry("/no-date")).not.toHaveProperty("lastModified");
});

it("leaves the empty blog out, as the menu does", async () => {
  vi.stubEnv("CONTENT_ROOT", "e2e/no-such-folder");
  expect(await paths()).not.toContain("/blog");
});
