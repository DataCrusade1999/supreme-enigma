import { canRender3D } from "@datacrusade1999/riso-tape/three/support";

export type Mode = "day" | "night";
type Scene3D = { setMode(mode: Mode): void; dispose(): void };

/**
 * Keeps a 3D scene over a page that is complete without it. It is loaded after
 * everything else, only on a desktop that can take it, follows the page's mode,
 * and goes away for good when anything fails.
 */
export function keepScene<S extends Scene3D>({
  load,
  onStart,
  onStop,
}: {
  /** Fetches the code. What it returns draws the scene. */
  load: () => Promise<(mode: Mode, onLost: () => void) => S>;
  onStart?: (scene: S) => void;
  onStop: () => void;
}) {
  const able = window.matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)");
  let scene: S | null = null;
  let loading = false;
  let failed = false;
  let left = false;

  const mode = (): Mode => (document.documentElement.classList.contains("dark") ? "night" : "day");

  function stop() {
    onStop();
    scene?.dispose();
    scene = null;
  }
  function fail() {
    failed = true;
    stop();
  }
  async function start() {
    if (left || failed || loading || scene || !canRender3D()) return;
    loading = true;
    try {
      const mount = await load();
      // The page may have been left, or the window narrowed, meanwhile.
      if (left || !able.matches) return;
      scene = mount(mode(), fail);
      onStart?.(scene);
    } catch {
      fail();
    } finally {
      loading = false;
    }
  }

  // After the page has loaded, when the browser has nothing better to do.
  let idle = 0;
  const whenIdle = () => {
    idle = window.requestIdleCallback
      ? window.requestIdleCallback(() => void start(), { timeout: 3000 })
      : window.setTimeout(() => void start(), 200);
  };
  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });

  const onAble = () => (able.matches ? void start() : stop());
  able.addEventListener("change", onAble);

  const theme = new MutationObserver(() => scene?.setMode(mode()));
  theme.observe(document.documentElement, { attributeFilter: ["class"] });

  return {
    scene: () => scene,
    leave() {
      left = true;
      window.removeEventListener("load", whenIdle);
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else clearTimeout(idle);
      able.removeEventListener("change", onAble);
      theme.disconnect();
      stop();
    },
  };
}
