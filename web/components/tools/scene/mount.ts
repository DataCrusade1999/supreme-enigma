import { MathUtils, PerspectiveCamera, WebGLRenderer } from "three";
import { createPace } from "../../home/harbour/pace";
import type { Mode } from "../../site/keep-scene";
import type { DoorState } from "../Door";
import { createDoor } from "./door";
import type { ObjectId } from "./objects";
import { createShelf } from "./shelf";

/** Without mouse movement for this long, the picture stands still. */
const IDLE_MS = 15_000;
const MAX_RATIO = 2;

export type View = { door: DoorState } | { tools: ObjectId[] };

export type ToolSceneOptions = {
  /** Gets a canvas of its own size, and loses it again on `dispose`. */
  host: HTMLElement;
  view: View;
  mode: Mode;
  /** After the first picture. */
  onReady: () => void;
  onLost: () => void;
};

export const createWorld = (view: View, mode: Mode) =>
  "door" in view ? createDoor(view.door, mode) : createShelf(view.tools, mode);

/** Draws the door or the tools' objects over their still pictures. */
export function mountToolScene({ host, view, mode, onReady, onLost }: ToolSceneOptions) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setClearColor(0, 0);
  // three only logs a shader the driver refuses, and draws nothing.
  renderer.debug.onShaderError = () => {
    failed = true;
  };
  const canvas = renderer.domElement;
  const camera = new PerspectiveCamera();
  const pace = createPace();
  let world = createWorld(view, mode);

  let looked = -1;
  let pointer = 0;
  let lean = 0;
  let time = 0;
  let last = 0;
  let request = 0;
  let soft = false;
  let ready = false;
  let failed = false;
  let disposed = false;
  let inView = true;
  let awake = performance.now() + IDLE_MS;

  function fit() {
    const ratio = soft ? 1 : Math.min(window.devicePixelRatio || 1, MAX_RATIO);
    renderer.setPixelRatio(ratio);
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    world.setRatio(ratio);
  }

  function frame(ms: number) {
    const seconds = Math.min(0.05, last ? ms / 1000 - last : 0.016);
    last = ms / 1000;
    if (!soft) {
      const verdict = pace.tick(seconds);
      if (verdict === "wait") return;
      if (verdict === "slow") {
        soft = true;
        fit();
      }
    }
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    // The first picture is the still's.
    if (ready) time += seconds;
    lean = MathUtils.damp(lean, pointer, 5, seconds);
    world.pose({ time, seconds: ready ? seconds : 0, looked, lean });
    camera.aspect = width / height;
    world.aim(camera, width, height);
    camera.updateProjectionMatrix();
    renderer.render(world.scene, camera);
    if (failed) onLost();
    else if (!ready) {
      ready = true;
      onReady();
    }
  }

  function loop(ms: number) {
    frame(ms);
    if (disposed) return;
    request = inView && ms < awake ? requestAnimationFrame(loop) : 0;
  }
  function start() {
    if (request || document.hidden) return;
    last = 0;
    request = requestAnimationFrame(loop);
  }
  function wake() {
    awake = performance.now() + IDLE_MS;
    start();
  }

  const onMove = (event: PointerEvent) => {
    pointer = (event.clientX / window.innerWidth) * 2 - 1;
    wake();
  };
  const onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(request);
      request = 0;
    } else start();
  };
  const views = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    start();
  });
  const sizes = new ResizeObserver(() => {
    fit();
    wake();
  });
  views.observe(host);
  sizes.observe(host);
  window.addEventListener("pointermove", onMove);
  document.addEventListener("visibilitychange", onVisibility);
  canvas.addEventListener("webglcontextlost", onLost);
  fit();
  host.append(canvas);
  start();

  return {
    /** Lifts an object, or opens the door further. -1 for none. */
    look(object: number) {
      if (object === looked) return;
      looked = object;
      wake();
    },
    setMode(next: Mode) {
      if (next === mode) return;
      mode = next;
      world.dispose();
      world = createWorld(view, mode);
      fit();
      wake();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(request);
      views.disconnect();
      sizes.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.remove();
      world.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

export type ToolSceneHandle = ReturnType<typeof mountToolScene>;
