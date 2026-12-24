import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { EntryList } from "./EntryList";

const post = { slug: "new", title: "New", date: "2026-02-01", summary: "About new.", tags: ["testing", "ci"] };

describe("EntryList", () => {
  it("shows the newest by itself and the others in a list, each with its date written out", () => {
    render(<EntryList path="/blog" entries={[post, { ...post, slug: "old", title: "Old", date: "2026-01-01", tags: [] }]} />);
    const newest = screen.getByRole("article");
    expect(within(newest).getByRole("link", { name: "New" })).toHaveAttribute("href", "/blog/new");
    expect(newest).toHaveTextContent("1 February 2026");
    expect(newest).toHaveTextContent("About new.");
    expect(within(newest).getAllByRole("listitem").map((tag) => tag.textContent)).toEqual(["testing", "ci"]);

    const old = screen.getByRole("link", { name: "Old" });
    expect(old).toHaveAttribute("href", "/blog/old");
    expect(newest).not.toContainElement(old);
    expect(screen.getByText("1 January 2026")).toBeInTheDocument();
    expect(screen.getAllByRole("list", { name: "Tags" })).toHaveLength(1);
  });

  it("shows one entry without an empty list under it", () => {
    render(<EntryList path="/newsletter" entries={[{ slug: "hello", title: "Hello", date: "2026-01-01", summary: "First." }]} />);
    expect(screen.getByRole("link", { name: "Hello" })).toHaveAttribute("href", "/newsletter/hello");
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("lists an entry saved without a date", () => {
    render(<EntryList path="/blog" entries={[{ ...post, date: null }]} />);
    expect(screen.getByRole("link", { name: "New" })).toBeInTheDocument();
  });

  it("shows nothing when there is nothing", () => {
    const { container } = render(<EntryList path="/blog" entries={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
