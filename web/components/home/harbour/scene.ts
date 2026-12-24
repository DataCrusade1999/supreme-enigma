import { MathUtils, PerspectiveCamera, Vector3, WebGLRenderer } from "three";
import { createPace } from "./pace";
import { createWorld, fieldOfView, SHOTS, STOPS, WIDE, type Mode } from "./world";

/** Without mouse movement for this long, the picture stands still. */
const IDLE_MS = 20_000;
const MAX_RATIO = 2;
/** The lowest thing in the harbour: the bottom of the ship's near side. */
const KEEL = new Vector3(0, -0.35, 6.1);

export type HarbourOptions = {
  harbour: HTMLCanvasElement;
  voyage: HTMLCanvasElement;
  /** The line under the name, which nothing tall may cover. */
  words: HTMLElement;
  mode: Mode;
  /** After the first picture. */
  onReady: () => void;
  onLost: () => void;
};

/** Two views of one harbour: drawn by one renderer, copied to each canvas. */
export function mountHarbour({ harbour, voyage, words, mode, onReady, onLost }: HarbourOptions) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setClearColor(0, 0);
  renderer.info.autoReset = false;
  // three only logs a shader the driver refuses, and draws nothing.
  renderer.debug.onShaderError = () => {
    failed = true;
  };
  const source = renderer.domElement;
  const world = createWorld();
  world.setMode(mode);

  const harbourCamera = new PerspectiveCamera(32, 1.6, 0.5, 200);
  const voyageCamera = new PerspectiveCamera(30, 2.6, 0.3, 200);
  const position = WIDE.position.clone();
  const target = WIDE.target.clone();
  const point = new Vector3();
  const pointer = { x: 0, y: 0 };
  const eased = { x: 0, y: 0 };
  const inView = new Map<Element, boolean>([
    [harbour, true],
    [voyage, true],
  ]);

  let look = -1;
  let stop = STOPS.length - 1;
  let shipX = -11;
  let spin = 0;
  let boost = 0;
  let drop: number | null = null;
  let last = 0;
  let request = 0;
  let ready = false;
  let failed = false;
  let disposed = false;
  let ratio = 1;
  const pace = createPace();
  // What a slow device gives up: first sharpness, then every other frame of
  // each view while both are on screen.
  let soft = false;
  let turns = false;
  let turn = false;
  let awake = performance.now() + IDLE_MS;

  /** Where the words end, and the highest point of the harbour under them. */
  function headroom(width: number, height: number) {
    const frame = harbour.getBoundingClientRect();
    const line = words.getBoundingClientRect();
    const edge = line.right - frame.left + 24;
    harbourCamera.clearViewOffset();
    harbourCamera.updateMatrixWorld();
    let top = height;
    for (const tip of world.tall) {
      point.copy(tip).project(harbourCamera);
      if (((point.x + 1) / 2) * width < edge) top = Math.min(top, ((1 - point.y) / 2) * height);
    }
    return { floor: line.bottom - frame.top + 14, top };
  }

  /** Zooms out on a low picture, so that the ship still fits below the words. */
  function fitHarbour() {
    const width = harbour.clientWidth;
    const height = harbour.clientHeight;
    if (!width || !height) return;
    harbourCamera.aspect = width / height;
    harbourCamera.fov = fieldOfView(32, 1.62, harbourCamera.aspect);
    harbourCamera.zoom = 1;
    harbourCamera.position.copy(WIDE.position);
    harbourCamera.lookAt(WIDE.target);
    const { floor, top } = headroom(width, height);
    const bottom = ((1 - point.copy(KEEL).project(harbourCamera).y) / 2) * height;
    harbourCamera.zoom = Math.min(1, (height - floor - 10) / (bottom - top));
  }

  /** Slides the picture down until nothing tall stands in front of the words. */
  function clearWords(width: number, height: number, ease: number) {
    const { floor, top } = headroom(width, height);
    const need = Math.max(0, floor - top);
    drop = drop === null ? need : drop + (need - drop) * ease;
    harbourCamera.setViewOffset(width, height, 0, -drop, width, height);
  }

  function draw(canvas: HTMLCanvasElement, camera: PerspectiveCamera, ease?: number) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const w = Math.round(width * ratio);
    const h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    camera.aspect = width / height;
    camera.fov = canvas === harbour ? fieldOfView(32, 1.62, camera.aspect) : fieldOfView(30, 2.2, camera.aspect);
    camera.updateProjectionMatrix();
    if (ease !== undefined) clearWords(width, height, ease);
    world.show(canvas === harbour ? "harbour" : "voyage");
    renderer.setViewport(0, 0, width, height);
    renderer.render(world.scene, camera);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, w, h);
    // The viewport starts at the bottom left of the renderer's canvas.
    context.drawImage(source, 0, source.height - h, w, h, 0, 0, w, h);
  }

  /** One buffer that holds either view, so drawing both never resizes it. */
  function fit() {
    ratio = soft ? 1 : Math.min(window.devicePixelRatio || 1, MAX_RATIO);
    renderer.setPixelRatio(ratio);
    world.setRatio(ratio);
    renderer.setSize(
      Math.max(harbour.clientWidth, voyage.clientWidth, 1),
      Math.max(harbour.clientHeight, voyage.clientHeight, 1),
      false,
    );
    fitHarbour();
  }

  function frame(ms: number) {
    const time = ms / 1000;
    const step = Math.min(0.05, last ? time - last : 0.016);
    last = time;
    if (!turns) {
      const verdict = pace.tick(step);
      if (verdict === "wait") return;
      if (verdict === "slow") {
        if (ratio > 1) {
          soft = true;
          fit();
        } else turns = true;
      }
    }

    const ease = 1 - Math.exp(-step * 3.2);
    eased.x += (pointer.x - eased.x) * ease;
    eased.y += (pointer.y - eased.y) * ease;
    const shot = SHOTS[look] ?? WIDE;
    position.lerp(shot.position, ease);
    target.lerp(shot.target, ease);
    harbourCamera.position.set(position.x + eased.x * 2.6, position.y - eased.y * 1.1, position.z);
    harbourCamera.lookAt(target);
    world.face(Math.atan2(harbourCamera.position.x - target.x, harbourCamera.position.z - target.z));
    voyageCamera.position.set(-9.5 + eased.x * 0.8, 3.1, 12.2);
    voyageCamera.lookAt(3.4, 0.8 - eased.y * 0.2, 2.4);

    boost += ((look === 3 ? 1 : 0) - boost) * ease;
    spin += step * (0.1 + boost * 0.7);
    shipX += MathUtils.clamp(STOPS[stop] - shipX, -step * 2.6, step * 2.6);
    world.pose({ time, spin, shipX, calling: look === 2 });

    renderer.info.reset();
    const both = inView.get(harbour) && inView.get(voyage);
    turn = !turn;
    const only = both && turns ? (turn ? harbour : voyage) : null;
    if (inView.get(harbour) && only !== voyage) draw(harbour, harbourCamera, Math.min(1, ease * 2));
    if (inView.get(voyage) && only !== harbour) draw(voyage, voyageCamera);
    if (failed) {
      onLost();
      return;
    }
    if (!ready) {
      ready = true;
      onReady();
    }
  }

  function loop(ms: number) {
    frame(ms);
    if (disposed) return;
    const visible = inView.get(harbour) || inView.get(voyage);
    request = visible && ms < awake ? requestAnimationFrame(loop) : 0;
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
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
    wake();
  };
  const onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(request);
      request = 0;
    } else start();
  };
  const views = new IntersectionObserver((entries) => {
    for (const entry of entries) inView.set(entry.target, entry.isIntersecting);
    start();
  });
  const sizes = new ResizeObserver(() => {
    fit();
    // Straight to the new place, and long enough awake to show it.
    drop = null;
    wake();
  });
  for (const canvas of [harbour, voyage]) {
    views.observe(canvas);
    sizes.observe(canvas);
  }
  window.addEventListener("pointermove", onMove);
  document.addEventListener("visibilitychange", onVisibility);
  source.addEventListener("webglcontextlost", onLost);
  fit();
  start();

  return {
    /** Draw calls and triangles of the last frame, both views together. */
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    /** Moves the camera to a project, or back with -1. */
    look(project: number) {
      if (project === look) return;
      look = project;
      wake();
    },
    /** Sends the ship to a step. */
    sail(step: number) {
      if (step === stop) return;
      stop = step;
      wake();
    },
    setMode(next: Mode) {
      world.setMode(next);
      wake();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(request);
      views.disconnect();
      sizes.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVisibility);
      source.removeEventListener("webglcontextlost", onLost);
      world.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

export type HarbourScene = ReturnType<typeof mountHarbour>;
