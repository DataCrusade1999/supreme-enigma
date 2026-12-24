import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ToolSceneOptions, View } from "./scene/mount";
import { ToolScene } from "./ToolScene";

const { mountToolScene } = vi.hoisted(() => ({ mountToolScene: vi.fn() }));
vi.mock("@datacrusade1999/riso-tape/three/support", () => ({ canRender3D: () => true }));
vi.mock("./scene/mount", () => ({ mountToolScene }));

const scene = { look: vi.fn(), setMode: vi.fn(), dispose: vi.fn() };
const options = () => mountToolScene.mock.lastCall![0] as ToolSceneOptions;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  mountToolScene.mockReturnValue(scene);
  document.documentElement.classList.remove("dark");
});

async function open(view: View, byDay?: boolean) {
  const { container } = render(
    <>
      <a href="#first" data-look="0">
        first
      </a>
      <a href="#none">none</a>
      <ToolScene view={view} byDay={byDay} />
    </>,
  );
  await act(() => new Promise((done) => setTimeout(done, 300)));
  return container.querySelector(".tool-scene")!;
}

it("replaces the picture only after its own first one, and gives it back when WebGL is lost", async () => {
  const host = await open({ door: "ajar" });
  expect(options()).toMatchObject({ host, view: { door: "ajar" }, mode: "day" });
  expect(host).not.toHaveAttribute("data-on");
  act(() => options().onReady());
  expect(host).toHaveAttribute("data-on");
  act(() => options().onLost());
  expect(host).not.toHaveAttribute("data-on");
  expect(scene.dispose).toHaveBeenCalledOnce();
});

it("looks at what is under the mouse or the keyboard, anywhere on the page", async () => {
  await open({ tools: ["dns"] });
  fireEvent.pointerOver(screen.getByText("first"));
  expect(scene.look).toHaveBeenLastCalledWith(0);
  fireEvent.pointerOver(screen.getByText("none"));
  expect(scene.look).toHaveBeenLastCalledWith(-1);
  act(() => screen.getByText("first").focus());
  expect(scene.look).toHaveBeenLastCalledWith(0);
});

it("follows the page's mode, unless it stands on white in both", async () => {
  await open({ door: "ajar" });
  await act(async () => document.documentElement.classList.add("dark"));
  expect(scene.setMode).toHaveBeenLastCalledWith("night");
  scene.setMode.mockClear();
  await open({ tools: ["dns"] }, true);
  expect(options().mode).toBe("day");
});
