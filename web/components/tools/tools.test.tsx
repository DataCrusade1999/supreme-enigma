import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { TOOLS } from "../../lib/route-gate";
import { Band, Fact, Facts, Section } from "./Band";
import { Door, Gate } from "./Door";
import { ToolBanner } from "./ToolBanner";
import { ToolFrame } from "./ToolFrame";
import { ToolIcon } from "./ToolIcon";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const ART = join(__dirname, "../../public/art");

describe("ToolFrame", () => {
  it("has the way home, the way to the tools and the page's main part", () => {
    render(<ToolFrame tool="dns">Numbers</ToolFrame>);
    const header = within(screen.getByRole("banner"));
    expect(header.getByRole("link", { name: "Ashutosh Pandey" })).toHaveAttribute("href", "/");
    expect(header.getByRole("link", { name: "Tools" })).toHaveAttribute("href", "/tools");
    expect(header.getByRole("link", { name: "Tools" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("main")).toHaveTextContent("Numbers");
    expect(screen.getByRole("main")).toHaveAttribute("id", "content");
  });

  it("marks the list of tools as the current page", () => {
    render(<ToolFrame hub>x</ToolFrame>);
    expect(screen.getByRole("link", { name: "Tools" })).toHaveAttribute("aria-current", "page");
  });

  it("has no link to the tools at the door", () => {
    render(<Gate title="Sign in">x</Gate>);
    expect(screen.queryByRole("link", { name: "Tools" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Sign in" })).toBeInTheDocument();
  });
});

describe("ToolBanner", () => {
  it("is the page's heading, with a picture only for the eyes", () => {
    const { container } = render(
      <ToolBanner tool="vpn" title="VPN" lead="Devices.">
        <p>Online</p>
      </ToolBanner>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "VPN" })).toBeInTheDocument();
    expect(screen.getByText("Online")).toBeInTheDocument();
    expect(container.querySelector(".tool-banner-art")).toHaveAttribute("aria-hidden", "true");
  });
});

it("names a section by its heading", () => {
  render(
    <Band>
      <Section label="VM">
        <Facts>
          <Fact name="Load">4%</Fact>
        </Facts>
      </Section>
    </Band>,
  );
  const section = within(screen.getByRole("region", { name: "VM" }));
  expect(section.getByRole("heading", { level: 2, name: "VM" })).toBeInTheDocument();
  expect(section.getByRole("term")).toHaveTextContent("Load");
  expect(section.getByRole("definition")).toHaveTextContent("4%");
});

describe("the pictures", () => {
  const files = readdirSync(ART);

  it.each(TOOLS)("$name has an icon and a still for each mode", ({ id, kind }) => {
    const { container } = render(<ToolIcon tool={id} kind={kind} />);
    expect(container.querySelector("svg")!.children.length).toBeGreaterThan(0);
    expect(files).toContain(`${id}-day.webp`);
    expect(files).toContain(`${id}-night.webp`);
  });

  it.each(["ajar", "shut", "chain", "locked"] as const)("the door %s has a still, and lets light out only when it is open", (state) => {
    const { container } = render(<Door state={state} />);
    for (const part of Array.from(container.children)) expect(part).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector(".tool-light") !== null).toBe(state === "ajar" || state === "chain");
    expect(files).toContain(`door-${state}-day.webp`);
  });

  it("no tool's still is heavier than 12 KB, and no door's than 60 KB", () => {
    for (const file of files) {
      const limit = file.startsWith("door-") ? 60 : 12;
      expect(statSync(join(ART, file)).size, file).toBeLessThan(limit * 1024);
    }
  });
});
