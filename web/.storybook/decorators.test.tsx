import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { THEME_CHANGE_EVENT } from "../lib/site/theme";
import { SiteTheme, withSiteTheme } from "./decorators";

describe("SiteTheme", () => {
  it("puts dark on documentElement and fires the theme event after children mount", () => {
    // ThemeToggle reads the class in its own mount effect and re-reads on this
    // event. A parent's effect runs after a child's, so the event is what
    // makes the toggle's icon match the page in a fresh dark-mode load.
    const onChange = vi.fn();
    window.addEventListener(THEME_CHANGE_EVENT, onChange);

    render(
      <SiteTheme theme="dark">
        <p>story</p>
      </SiteTheme>,
    );

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
  });

  it("removes dark for the light theme", () => {
    document.documentElement.classList.add("dark");

    render(
      <SiteTheme theme="light">
        <p>story</p>
      </SiteTheme>,
    );

    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});

describe("withSiteTheme", () => {
  it("reads the theme global, defaulting to dark", () => {
    document.documentElement.classList.remove("dark");
    function Wrapped() {
      return <>{withSiteTheme(() => <p>story</p>, { globals: {} } as never)}</>;
    }

    render(<Wrapped />);

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    document.documentElement.classList.remove("dark");
  });
});
