import { afterEach, describe, expect, it, vi } from "vitest";
import { commands } from "./commands";
import { TOOLS } from "../route-gate";

const inGroup = (group: string, onToolPage = false) =>
  commands({ onToolPage, dark: false })
    .filter((command) => command.group === group)
    .map((command) => command.label);

describe("commands", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("lists the site's pages by their names in the menu", () => {
    vi.stubEnv("HAS_POSTS", "1");
    expect(inGroup("Pages")).toEqual([
      "Home",
      "Projects",
      "Blog",
      "Newsletter",
      "Resume",
      "About",
      "Contact",
      "Tools",
    ]);
  });

  it("leaves the blog out while it has no posts, as the menu does", () => {
    vi.stubEnv("HAS_POSTS", "");
    expect(inGroup("Pages")).not.toContain("Blog");
  });

  it("lists every tool by its name, and on a public page says they need a sign-in", () => {
    const names = TOOLS.map((tool) => tool.name);
    expect(inGroup("Behind sign-in")).toEqual(names);
    expect(inGroup("Tools", true)).toEqual(names);
  });

  it("sends each tool to its own address", () => {
    const list = commands({ onToolPage: true, dark: false });
    for (const tool of TOOLS) {
      expect(list.find((command) => command.id === tool.id)?.href).toBe(tool.href);
    }
  });

  it("names the mode the switch will bring", () => {
    const action = (dark: boolean) =>
      commands({ onToolPage: false, dark }).find((command) => command.id === "theme");
    expect(action(true)?.label).toBe("Switch to day mode");
    expect(action(false)?.label).toBe("Switch to night mode");
    expect(action(false)?.href).toBeUndefined();
  });
});
