import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import ContactPage from "./page";

describe("ContactPage", () => {
  // LinkedIn is left out until there is an address for it.
  it("links to the real email and GitHub profile, and nothing else", () => {
    render(<ContactPage />);
    expect(
      screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["hello@ashutosh-pandey.com", "mailto:hello@ashutosh-pandey.com"],
      ["github.com/DataCrusade1999", "https://github.com/DataCrusade1999"],
    ]);
  });
});
