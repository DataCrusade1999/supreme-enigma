import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { SiteTheme, withSiteTheme } from "./decorators";

describe("SiteTheme", () => {
  it("puts dark on documentElement", () => {
    render(
      <SiteTheme theme="dark">
        <p>story</p>
      </SiteTheme>,
    );

    expect(document.documentElement.classList.contains("dark")).toBe(true);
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
