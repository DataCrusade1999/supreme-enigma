import { beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ThemeToggle } from "./ThemeToggle";
import { setTheme } from "../../lib/site/theme";

describe("ThemeToggle", () => {
  beforeEach(() => {
    document.documentElement.classList.add("dark");
    localStorage.clear();
  });

  // CSS shows one of the two from the class on <html>, so the label is right in
  // the server's HTML. e2e/theme.spec.ts checks which one is visible.
  it("carries both labels, for CSS to pick from", () => {
    render(<ThemeToggle />);
    expect(screen.getByText("Day")).toHaveClass("theme-dark-only");
    expect(screen.getByText("Night")).toHaveClass("theme-light-only");
  });

  it("switches from the theme the page is in, and saves the choice", () => {
    render(<ThemeToggle />);
    const button = screen.getByRole("button");

    fireEvent.click(button);
    expect(document.documentElement).not.toHaveClass("dark");
    expect(localStorage.getItem("theme")).toBe("light");

    // Something else, such as the command bar, changes it in between.
    act(() => setTheme("dark"));
    fireEvent.click(button);
    expect(document.documentElement).not.toHaveClass("dark");
  });
});
