import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import HomePage, { metadata } from "./page";

const all = vi.hoisted(() => vi.fn());
vi.mock("../../lib/keystatic-reader", () => ({
  getReader: () => ({ collections: { blog: { all } } }),
}));
vi.mock("../../lib/site/latest-release", () => ({
  releaseLine: async () => "v1.18.0, out since 7 December 2026.",
}));

const post = (slug: string, title: string, date: string) => ({ slug, entry: { title, date } });

beforeEach(() => {
  all.mockResolvedValue([]);
  // No wide screen, so no 3D.
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => {
  all.mockReset();
  vi.unstubAllGlobals();
});

describe("HomePage", () => {
  it("opens with the name and the line", async () => {
    render(await HomePage());
    expect(screen.getByRole("heading", { level: 1, name: "Ashutosh Pandey" })).toBeInTheDocument();
    expect(
      screen.getByText("I build small tools, check every change and keep them running."),
    ).toBeInTheDocument();
  });

  it("names its own official address, which its hourly refresh would get wrong", () => {
    expect(metadata.alternates?.canonical).toBe("/");
  });

  it("links the four projects in order", async () => {
    render(await HomePage());
    const band = screen.getByRole("region", { name: "Things I run" });
    expect(
      within(band)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["This website", "/projects/this-website"],
      ["riso-tape", "/projects/riso-tape"],
      ["Private network", "/projects/private-network"],
      ["BGM Looper", "/projects/bgm-looper"],
    ]);
    expect(band).toHaveTextContent("Turns a music track into one that loops without a seam.");
  });

  it("shows how a change ships, with the release that is out", async () => {
    render(await HomePage());
    const band = screen.getByRole("region", { name: "How a change ships" });
    expect(within(band).getAllByRole("listitem").map((step) => step.textContent)).toEqual([
      "devScanned, linted and tested.",
      "stageUsed by hand, then tested again on Windows and macOS.",
      "mainv1.18.0, out since 7 December 2026.",
    ]);
  });

  it("takes an email address", async () => {
    render(await HomePage());
    const signUp = screen.getByRole("region", { name: "New posts by email" });
    expect(within(signUp).getByRole("textbox", { name: /Email/ })).toHaveAttribute("type", "email");
  });

  // e2e/layout.spec.ts builds the same end by hand, since its site has posts.
  it("ends with the bottle in the sea, and no Writing section, until there is a post", async () => {
    const { container } = render(await HomePage());
    expect(screen.queryByRole("heading", { name: "Writing" })).toBeNull();
    const end = container.querySelector(".band-sheet.shore")!;
    expect(end.children).toHaveLength(2);
    expect(end.querySelector(":scope > section + .page-drawing > .bottle")).not.toBeNull();
  });

  it("shows the two newest posts", async () => {
    all.mockResolvedValue([
      post("a", "First", "2027-01-01"),
      post("c", "Third", "2027-03-01"),
      post("b", "Second", "2027-02-01"),
    ]);
    render(await HomePage());
    const writing = screen.getByRole("region", { name: "Writing" });
    expect(within(writing).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/blog/c",
      "/blog/b",
    ]);
  });

  it("keeps the drawings out of the accessibility tree", async () => {
    const { container } = render(await HomePage());
    for (const svg of Array.from(container.querySelectorAll("svg"))) {
      expect(svg.closest('[aria-hidden="true"]')).not.toBeNull();
    }
  });
});
