import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SiteFooter } from "./SiteFooter";

describe("SiteFooter", () => {
  it("has the copyright line and links to riso-tape, the source, the changelog and sign-in", () => {
    render(<SiteFooter />);
    expect(screen.getByText(`© ${new Date().getFullYear()} Ashutosh Pandey`)).toBeInTheDocument();
    expect(screen.getByText(/^Printed with/)).toHaveTextContent("Printed with riso-tape");
    expect(
      screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["riso-tape", "https://riso-tape.ashutosh-pandey.is-a.dev/"],
      ["Source", "https://github.com/DataCrusade1999/supreme-enigma"],
      ["Changelog", "https://github.com/DataCrusade1999/supreme-enigma/blob/main/CHANGELOG.md"],
      ["Sign in", "/login"],
    ]);
  });
});
