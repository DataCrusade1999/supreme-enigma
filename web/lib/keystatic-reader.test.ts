import { describe, expect, it } from "vitest";
import { getReader } from "./keystatic-reader";

describe("getReader", () => {
  it("resolves content/ relative to the repo root (not web/)", async () => {
    const reader = getReader();
    expect(await reader.collections.newsletter.list()).toContain("hello-newsletter");

    const entry = await reader.collections.newsletter.readOrThrow("hello-newsletter");
    expect(entry.title).toBe("Hello, newsletter");
    expect(await entry.content()).not.toBe("");
  });

  // Git doesn't keep an empty folder, so with no posts content/blog is missing.
  it("reads the blog as a list, also when its folder doesn't exist", async () => {
    expect(await getReader().collections.blog.all()).toBeInstanceOf(Array);
  });
});
