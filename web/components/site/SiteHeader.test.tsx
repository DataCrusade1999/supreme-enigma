import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { SiteHeader } from "./SiteHeader";

vi.mock("next/navigation", () => ({ usePathname: vi.fn() }));

describe("SiteHeader", () => {
  beforeEach(() => vi.mocked(usePathname).mockReturnValue("/about"));

  it("lists the public pages, no tool, and no blog while it is empty", () => {
    render(<SiteHeader />);
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Projects", "/projects"],
      ["Newsletter", "/newsletter"],
      ["Resume", "/resume"],
      ["About", "/about"],
      ["Contact", "/contact"],
    ]);
  });

  it("lists the blog once it has a post", async () => {
    vi.stubEnv("HAS_POSTS", "1");
    vi.resetModules();
    const { SiteHeader: WithPosts } = await import("./SiteHeader");
    vi.unstubAllEnvs();
    render(<WithPosts />);
    expect(screen.getByRole("link", { name: "Blog" })).toHaveAttribute("href", "/blog");
  });

  it("starts with the name, linking home, except on the home page", () => {
    const { rerender } = render(<SiteHeader />);
    expect(screen.getByRole("link", { name: "Ashutosh Pandey" })).toHaveAttribute("href", "/");

    // "/index" is what the server calls the home page when it refreshes it.
    for (const home of ["/", "/index"]) {
      vi.mocked(usePathname).mockReturnValue(home);
      rerender(<SiteHeader />);
      expect(screen.queryByRole("link", { name: "Ashutosh Pandey" }), home).not.toBeInTheDocument();
    }
  });

  it.each([
    ["/projects", "page"],
    ["/projects/riso-tape", "true"],
  ])("marks the section %s is in", (path, current) => {
    vi.mocked(usePathname).mockReturnValue(path);
    render(<SiteHeader />);
    expect(screen.getByRole("link", { name: "Projects" })).toHaveAttribute("aria-current", current);
    expect(screen.getByRole("link", { name: "About" })).not.toHaveAttribute("aria-current");
  });
});
