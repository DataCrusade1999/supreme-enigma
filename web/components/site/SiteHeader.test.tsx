import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { SiteHeader } from "./SiteHeader";

vi.mock("next/navigation", () => ({ usePathname: vi.fn() }));

describe("SiteHeader", () => {
  beforeEach(() => vi.mocked(usePathname).mockReturnValue("/about"));

  it("lists the six public pages, and no tool", () => {
    render(<SiteHeader />);
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Projects", "/projects"],
      ["Blog", "/blog"],
      ["Newsletter", "/newsletter"],
      ["Resume", "/resume"],
      ["About", "/about"],
      ["Contact", "/contact"],
    ]);
  });

  it("starts with the name, linking home, except on the home page", () => {
    const { rerender } = render(<SiteHeader />);
    expect(screen.getByRole("link", { name: "Ashutosh Pandey" })).toHaveAttribute("href", "/");

    vi.mocked(usePathname).mockReturnValue("/");
    rerender(<SiteHeader />);
    expect(screen.queryByRole("link", { name: "Ashutosh Pandey" })).not.toBeInTheDocument();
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
