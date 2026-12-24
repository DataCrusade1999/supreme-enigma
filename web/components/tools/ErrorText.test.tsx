import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ErrorText } from "./ErrorText";

const path = vi.hoisted(() => ({ now: "/tools/vpn" as string | null }));
vi.mock("next/navigation", () => ({ usePathname: () => path.now }));

afterEach(() => {
  path.now = "/tools/vpn";
});

describe("ErrorText", () => {
  it("links to the sign-in page, and back to this one, when the session has ended", () => {
    const { container } = render(<ErrorText error="unauthorized" />);
    expect(container).toHaveTextContent("You've been signed out. Sign in again (opens a new tab).");
    const link = screen.getByRole("link", { name: "Sign in again" });
    expect(link).toHaveAttribute("href", "/login?next=/tools/vpn");
    // A new tab keeps what is typed or waiting on this page.
    expect(link).toHaveAttribute("target", "_blank");
  });

  it.each([
    ["quota_exhausted", "You've used every run your grant allowed."],
    ["already pinned", "already pinned"],
  ])("says %s without a link", (error, text) => {
    const { container } = render(<ErrorText error={error} />);
    expect(container).toHaveTextContent(text);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("says what failed before why", () => {
    const { container } = render(<ErrorText what="Couldn't load users." error="unauthorized" />);
    expect(container).toHaveTextContent(/^Couldn't load users\. You've been signed out\./);
  });

  it("says only what failed when there is no reason", () => {
    const { container } = render(<ErrorText what="Couldn't load users." error={null} />);
    expect(container.textContent).toBe("Couldn't load users.");
  });
});
