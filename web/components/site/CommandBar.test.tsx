import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { CommandBar } from "./CommandBar";
import { TOOLS } from "../../lib/route-gate";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

async function open(from: Element = document.body) {
  fireEvent.keyDown(from, { key: "k", ctrlKey: true });
  // The bar's code is only loaded now.
  return screen.findByRole("dialog", { name: "Command bar" }, { timeout: 5_000 });
}

const type = (text: string) => {
  const box = screen.getByRole("combobox", { name: "Command bar" });
  fireEvent.change(box, { target: { value: text } });
  return box;
};

const headings = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByRole("group")
    .map((group) => document.getElementById(group.getAttribute("aria-labelledby")!)?.textContent);

describe("CommandBar", () => {
  beforeEach(() => {
    push.mockClear();
    document.documentElement.classList.remove("dark");
    localStorage.clear();
  });

  it("is closed until Ctrl+K", async () => {
    render(<CommandBar />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await open()).toBeInTheDocument();
  });

  it("shows the pages first on the public site", async () => {
    render(<CommandBar />);
    expect(headings(await open())).toEqual(["Pages", "Actions", "Behind sign-in"]);
  });

  it("shows the tools first on a tool page", async () => {
    render(<CommandBar onToolPage />);
    expect(headings(await open())).toEqual(["Tools", "Pages", "Actions"]);
  });

  it("draws a picture on every row", async () => {
    render(<CommandBar />);
    for (const row of within(await open()).getAllByRole("option")) {
      expect(row.querySelector("svg"), row.textContent!).not.toBeNull();
    }
  });

  it("finds a page as you type and opens it with Enter", async () => {
    render(<CommandBar />);
    const dialog = await open();
    const box = type("resume");
    expect(within(dialog).queryByRole("option", { name: "About" })).not.toBeInTheDocument();

    fireEvent.keyDown(box, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/resume");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("opens a tool on a click", async () => {
    render(<CommandBar />);
    const tool = TOOLS.find(({ id }) => id === "keystatic")!;
    fireEvent.click(within(await open()).getByRole("option", { name: new RegExp(tool.name) }));
    expect(push).toHaveBeenCalledWith("/keystatic");
  });

  it("switches the mode", async () => {
    render(<CommandBar />);
    fireEvent.click(within(await open()).getByRole("option", { name: "Switch to night mode" }));
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("theme")).toBe("dark");
    expect(push).not.toHaveBeenCalled();
  });

  it("keeps what is typed when Ctrl+K is pressed again", async () => {
    render(<CommandBar />);
    await open();
    const box = type("dns");
    fireEvent.keyDown(box, { key: "k", ctrlKey: true });
    expect(box).toHaveValue("dns");
  });

  it("closes on Escape and gives the focus back", async () => {
    render(
      <>
        <button>before</button>
        <CommandBar />
      </>,
    );
    const before = screen.getByRole("button", { name: "before" });
    before.focus();
    await open(before);
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
    await waitFor(() => expect(before).toHaveFocus());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
