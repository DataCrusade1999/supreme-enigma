import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { EntryPage } from "./EntryPage";

const newer = { slug: "newer", title: "The newer one", date: "2026-09-12" };
const older = { slug: "older", title: "The older one", date: "2026-07-01" };

function page(props: Partial<Parameters<typeof EntryPage>[0]> = {}) {
  render(
    <EntryPage kind="post" title="Hello" date="2026-08-01" newer={null} older={null} {...props}>
      <p>The text.</p>
    </EntryPage>,
  );
}

describe("EntryPage", () => {
  it("shows a post with its date, its tags and the way back", () => {
    page({ tags: ["testing"] });
    expect(screen.getByRole("heading", { level: 1, name: "Hello" })).toBeInTheDocument();
    expect(screen.getByText("1 August 2026")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Tags" })).toHaveTextContent("testing");
    expect(screen.getByRole("link", { name: "All posts" })).toHaveAttribute("href", "/blog");
    expect(within(screen.getByRole("article")).getByText("The text.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "New posts by email" })).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Subscribe to the newsletter" })).toBeInTheDocument();
  });

  it("says when an issue was sent", () => {
    page({ kind: "issue" });
    expect(screen.getByText("Emailed to subscribers on 1 August 2026")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All issues" })).toHaveAttribute("href", "/newsletter");
    expect(screen.getByRole("heading", { name: "New issues by email" })).toBeInTheDocument();
  });

  it("links what came after and before", () => {
    page({ newer, older });
    const beside = screen.getByRole("complementary");
    expect(within(beside).getByRole("heading", { name: "More posts" })).toBeInTheDocument();
    expect(within(beside).getByText("Newer, 12 September 2026")).toBeInTheDocument();
    expect(within(beside).getByRole("link", { name: "The newer one" })).toHaveAttribute("href", "/blog/newer");
    expect(within(beside).getByText("Older, 1 July 2026")).toBeInTheDocument();
    expect(within(beside).getByRole("link", { name: "The older one" })).toHaveAttribute("href", "/blog/older");
  });

  it("leaves out a neighbour that isn't there, and the heading with both", () => {
    page({ older });
    expect(screen.queryByText(/Newer/)).toBeNull();
    expect(screen.getByText(/Older/)).toBeInTheDocument();
  });

  it("has no list of others for an only post", () => {
    page();
    expect(screen.queryByRole("heading", { name: "More posts" })).toBeNull();
  });

  it("shows a page saved without a date", () => {
    page({ kind: "issue", date: null, older: { ...older, date: null } });
    expect(screen.queryByText(/Emailed/)).toBeNull();
    expect(screen.getByText("Older")).toBeInTheDocument();
  });
});
