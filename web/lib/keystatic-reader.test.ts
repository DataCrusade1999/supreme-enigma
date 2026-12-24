import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getReader } from "./keystatic-reader";

describe("getReader", () => {
  it("resolves content/ relative to the repo root (not web/)", () => {
    expect(existsSync(path.join(getReader().repoPath, "web", "package.json"))).toBe(true);
  });

  // Git doesn't keep an empty folder, so with no posts content/blog is missing.
  it.each(["blog", "newsletter"] as const)(
    "reads the %s as a list, also when its folder doesn't exist",
    async (name) => {
      expect(await getReader().collections[name].all()).toBeInstanceOf(Array);
    },
  );
});
