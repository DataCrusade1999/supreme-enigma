import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import ToolsPage from "./page";
import { TOOLS } from "../../lib/route-gate";

// CommandBar (rendered here because the hub sits outside the (site) group)
// calls useRouter, which has no app router mounted under jsdom.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

// A factory can't use the file's own imports: vi.mock is hoisted above them.
vi.mock("../../lib/authz/visible-tools", async () => {
  const { TOOLS } = await import("../../lib/route-gate");
  return { visibleTools: vi.fn(async () => TOOLS) };
});

vi.mock("../../lib/authz/my-grants", () => ({
  myGrants: vi.fn(async () => []),
  describeGrant: vi.fn(() => "News Desk ask: 7 of 20 left, until 9 Oct 2026"),
}));

// An async server component: resolve its JSX first, then render (TESTING.md).
const hub = (query: Record<string, string> = {}) => ToolsPage({ searchParams: Promise.resolve(query) });

// The header's switch has a status line of its own.
const inPage = () => within(screen.getByRole("main"));

describe("ToolsPage", () => {
  it("renders the hub heading", async () => {
    render(await hub());
    expect(screen.getByRole("heading", { level: 1, name: "Tools" })).toBeInTheDocument();
  });

  it("links to every tool in TOOLS, so a new entry there shows up here", async () => {
    render(await hub());
    for (const tool of TOOLS) {
      expect(screen.getByRole("link", { name: new RegExp(tool.name) })).toHaveAttribute(
        "href",
        tool.href,
      );
    }
  });

  it("stands one picture on the shelf for each tool", async () => {
    const { container } = render(await hub());
    expect(container.querySelectorAll(".tool-row > .tool-still")).toHaveLength(TOOLS.length);
  });

  it("prints each tool's blurb", async () => {
    render(await hub());
    for (const tool of TOOLS) {
      expect(screen.getByText(tool.blurb)).toBeInTheDocument();
    }
  });

  it("keeps a way back to the public site", async () => {
    render(await hub());
    expect(screen.getByRole("link", { name: "Ashutosh Pandey" })).toHaveAttribute("href", "/");
  });

  it("links to passkey setup through a fresh sign-in, so Cognito has a session to add it to", async () => {
    render(await hub());
    expect(screen.getByRole("link", { name: "Add a passkey" })).toHaveAttribute(
      "href",
      "/api/auth/login?as=owner&next=%2Fapi%2Fauth%2Fpasskey",
    );
  });

  it.each([
    ["added", "Passkey added. Use it the next time you sign in."],
    ["failed", "The passkey was not added."],
  ])("reports passkey=%s", async (passkey, message) => {
    render(await hub({ passkey }));
    expect(inPage().getByRole("status")).toHaveTextContent(message);
  });

  it("shows no passkey message otherwise", async () => {
    render(await hub({ passkey: "anything" }));
    expect(inPage().queryByRole("status")).not.toBeInTheDocument();
  });

  it("lists only the tools visibleTools returns", async () => {
    const { visibleTools } = await import("../../lib/authz/visible-tools");
    vi.mocked(visibleTools).mockResolvedValueOnce(TOOLS.filter((t) => t.id === "news-desk"));
    render(await hub());
    expect(screen.getByRole("link", { name: /News Desk/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Resume admin/ })).not.toBeInTheDocument();
  });

  it("says nothing is open yet, with a way to ask, when no tool is visible", async () => {
    const { visibleTools } = await import("../../lib/authz/visible-tools");
    vi.mocked(visibleTools).mockResolvedValueOnce([]);
    render(await hub());
    expect(screen.getByText(/Nothing is open to this account yet\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "access@ashutosh-pandey.com" }).getAttribute("href")).toMatch(
      /^mailto:access@ashutosh-pandey\.com/,
    );
  });

  it("does not show the empty line when there are tools", async () => {
    render(await hub());
    expect(screen.queryByText(/Nothing is open/)).not.toBeInTheDocument();
  });

  it("lists the viewer's grants when there are any", async () => {
    const { myGrants } = await import("../../lib/authz/my-grants");
    vi.mocked(myGrants).mockResolvedValueOnce([{ action: "newsdesk:ask" } as never]);
    render(await hub());
    expect(screen.getByText("News Desk ask: 7 of 20 left, until 9 Oct 2026")).toBeInTheDocument();
  });
});
