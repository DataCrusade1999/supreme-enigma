import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import BlogPage from "./page";

const all = vi.hoisted(() => vi.fn());
vi.mock("../../../lib/keystatic-reader", () => ({
  getReader: () => ({ collections: { blog: { all } } }),
}));

const post = (slug: string, title: string, date: string) => ({
  slug,
  entry: { title, date, summary: `About ${title}`, tags: [] },
});

afterEach(() => all.mockReset());

describe("BlogPage", () => {
  it("lists the posts, newest first", async () => {
    all.mockResolvedValue([post("old", "Old", "2026-01-01"), post("new", "New", "2026-02-01")]);
    render(await BlogPage());
    expect(screen.getByRole("heading", { level: 1, name: "Blog" })).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/blog/new",
      "/blog/old",
    ]);
  });

  it("says there is nothing yet when there are no posts", async () => {
    all.mockResolvedValue([]);
    render(await BlogPage());
    expect(screen.getByText("Nothing here yet.")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });
});
