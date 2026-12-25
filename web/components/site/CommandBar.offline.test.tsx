import { Component, type ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { CommandBar } from "./CommandBar";

// What a tab sees when it is offline, or older than the last deployment.
const { asked } = vi.hoisted(() => ({ asked: vi.fn() }));
vi.mock("./CommandPanel", () => {
  asked();
  throw new Error("the chunk is gone");
});

class ErrorScreen extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? "error screen" : this.props.children;
  }
}

it("leaves the page alone when its code can't be loaded", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  render(
    <ErrorScreen>
      <p>the page</p>
      <CommandBar />
    </ErrorScreen>,
  );
  await act(async () => {
    fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
    await vi.waitFor(() => expect(asked).toHaveBeenCalled());
    await new Promise((done) => setTimeout(done, 50));
  });
  expect(screen.getByText("the page")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
