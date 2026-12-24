import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import NewsletterPage from "./page";

const all = vi.hoisted(() => vi.fn());
vi.mock("../../../lib/keystatic-reader", () => ({
  getReader: () => ({ collections: { newsletter: { all } } }),
}));

const issue = (slug: string, title: string, date: string) => ({
  slug,
  entry: { title, date, summary: `About ${title}` },
});

afterEach(() => all.mockReset());

describe("NewsletterPage", () => {
  it("lists the issues, newest first, under the sign-up", async () => {
    all.mockResolvedValue([issue("old", "Old", "2026-01-01"), issue("new", "New", "2026-02-01")]);
    render(await NewsletterPage());
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/newsletter/new",
      "/newsletter/old",
    ]);
    expect(screen.getByRole("form", { name: "Subscribe to the newsletter" })).toBeInTheDocument();
    expect(screen.queryByText(/No issues yet/)).toBeNull();
  });

  it("says there are none yet, and still takes an address", async () => {
    all.mockResolvedValue([]);
    render(await NewsletterPage());
    expect(screen.getByText("No issues yet. The first one goes to everyone on the list.")).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Subscribe to the newsletter" })).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });
});
