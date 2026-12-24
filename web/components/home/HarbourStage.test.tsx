import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HarbourStage } from "./HarbourStage";
import type { HarbourOptions } from "./harbour/scene";

const { canRender3D, mountHarbour } = vi.hoisted(() => ({
  canRender3D: vi.fn(),
  mountHarbour: vi.fn(),
}));
vi.mock("@datacrusade1999/riso-tape/three/support", () => ({ canRender3D }));
vi.mock("./harbour/scene", () => ({ mountHarbour }));

const scene = { look: vi.fn(), sail: vi.fn(), setMode: vi.fn(), dispose: vi.fn(), info: vi.fn() };
const options = () => mountHarbour.mock.lastCall![0] as HarbourOptions;

let able: { matches: boolean; change: () => void };

beforeEach(() => {
  const listeners = new Set<() => void>();
  able = { matches: true, change: () => listeners.forEach((listener) => listener()) };
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return able.matches;
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }));
  vi.stubGlobal("requestIdleCallback", (run: () => void) => window.setTimeout(run, 0));
  vi.stubGlobal("cancelIdleCallback", (id: number) => window.clearTimeout(id));
  canRender3D.mockReturnValue(true);
  mountHarbour.mockReturnValue(scene);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  document.documentElement.classList.remove("dark");
});

async function open() {
  const view = render(
    <HarbourStage>
      <p data-words>line</p>
      <canvas data-view="harbour" />
      <canvas data-view="voyage" />
      <ul>
        <li data-look="0">
          <a href="#a">first</a>
        </li>
        <li data-look="3">
          <a href="#d">fourth</a>
        </li>
        <li data-sail="1">stage</li>
      </ul>
    </HarbourStage>,
  );
  await act(() => new Promise((done) => setTimeout(done, 30)));
  return view.container.firstElementChild as HTMLElement;
}

describe("HarbourStage", () => {
  it("leaves the drawings alone on a device without 3D", async () => {
    canRender3D.mockReturnValue(false);
    const home = await open();
    expect(mountHarbour).not.toHaveBeenCalled();
    expect(home.dataset.scene).toBeUndefined();
  });

  it("shows the scene only after its first picture", async () => {
    const home = await open();
    expect(mountHarbour).toHaveBeenCalledOnce();
    expect(home.dataset.scene).toBeUndefined();
    options().onReady();
    expect(home.dataset.scene).toBe("on");
  });

  it("brings the drawings back when WebGL is lost, and doesn't try again", async () => {
    const home = await open();
    options().onReady();
    options().onLost();
    expect(home.dataset.scene).toBeUndefined();
    expect(scene.dispose).toHaveBeenCalledOnce();
    await act(async () => able.change());
    expect(mountHarbour).toHaveBeenCalledOnce();
  });

  it("keeps the drawings when the scene fails to start", async () => {
    mountHarbour.mockImplementation(() => {
      throw new Error("no WebGL");
    });
    expect((await open()).dataset.scene).toBeUndefined();
  });

  it("goes back to the drawings on a narrow window, and returns with a wide one", async () => {
    const home = await open();
    options().onReady();
    able.matches = false;
    await act(async () => able.change());
    expect(home.dataset.scene).toBeUndefined();
    expect(scene.dispose).toHaveBeenCalledOnce();
    able.matches = true;
    await act(async () => able.change());
    expect(mountHarbour).toHaveBeenCalledTimes(2);
  });

  it("starts in the page's mode and follows it", async () => {
    document.documentElement.classList.add("dark");
    await open();
    expect(options().mode).toBe("night");
    await act(async () => document.documentElement.classList.remove("dark"));
    expect(scene.setMode).toHaveBeenLastCalledWith("day");
  });

  it("looks at the project under the mouse or the keyboard, and sails to a step", async () => {
    const home = await open();
    fireEvent.pointerOver(screen.getByText("fourth"));
    expect(scene.look).toHaveBeenLastCalledWith(3);
    fireEvent.pointerOver(screen.getByText("stage"));
    expect(scene.look).toHaveBeenLastCalledWith(-1);
    expect(scene.sail).toHaveBeenLastCalledWith(1);
    act(() => screen.getByText("first").focus());
    expect(scene.look).toHaveBeenLastCalledWith(0);
    fireEvent.pointerLeave(home);
    expect(scene.look).toHaveBeenLastCalledWith(0);
    expect(scene.sail).toHaveBeenLastCalledWith(2);
  });

  it("starts on what already has the keyboard", async () => {
    // Focus moves while the scene is still loading.
    const opened = open();
    screen.getByText("fourth").focus();
    scene.look.mockClear();
    await opened;
    expect(scene.look).toHaveBeenLastCalledWith(3);
  });

  it("cleans up when the page is left", async () => {
    await open();
    document.body.replaceChildren();
    const { unmount } = render(<HarbourStage>x</HarbourStage>);
    unmount();
    await act(() => new Promise((done) => setTimeout(done, 30)));
    expect(mountHarbour).toHaveBeenCalledOnce();
  });
});
