"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { canRender3D } from "@datacrusade1999/riso-tape/three/support";
import type { HarbourScene } from "./harbour/scene";

const LAST_STEP = 2;

/**
 * The home page's wrapper. The page inside is complete without this; on a
 * desktop that can take it, the harbour in 3D is loaded after everything else
 * and laid over the drawings. If anything goes wrong the drawings come back.
 */
export function HarbourStage({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const home = root.current!;
    const able = window.matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)");
    let scene: HarbourScene | null = null;
    let loading = false;
    let failed = false;
    let left = false;

    const mode = () => (document.documentElement.classList.contains("dark") ? "night" : "day");

    function stop() {
      delete home.dataset.scene;
      scene?.dispose();
      scene = null;
    }
    function fail() {
      failed = true;
      stop();
    }
    // What the mouse or the keyboard is on: a project moves the camera to its
    // building, a step sends the ship to its buoy.
    const aim = (target: EventTarget | null) => {
      const at = target instanceof Element ? target : null;
      const project = at?.closest<HTMLElement>("[data-look]")?.dataset.look;
      const step = at?.closest<HTMLElement>("[data-sail]")?.dataset.sail;
      scene?.look(Number(project ?? -1));
      scene?.sail(Number(step ?? LAST_STEP));
    };
    async function start() {
      if (left || failed || loading || scene || !canRender3D()) return;
      loading = true;
      try {
        const { mountHarbour } = await import("./harbour/scene");
        // The page may have been left, or the window narrowed, meanwhile.
        if (left || !able.matches) return;
        scene = mountHarbour({
          harbour: home.querySelector<HTMLCanvasElement>('[data-view="harbour"]')!,
          voyage: home.querySelector<HTMLCanvasElement>('[data-view="voyage"]')!,
          words: home.querySelector<HTMLElement>("[data-words]")!,
          mode: mode(),
          onReady: () => (home.dataset.scene = "on"),
          onLost: fail,
        });
        aim(home.querySelector("[data-look]:hover, [data-sail]:hover") ?? document.activeElement);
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

    const onOver = (event: Event) => aim(event.target);
    const onLeave = () => aim(document.activeElement);
    const onFocusOut = (event: FocusEvent) => aim(event.relatedTarget);
    home.addEventListener("pointerover", onOver);
    home.addEventListener("focusin", onOver);
    home.addEventListener("pointerleave", onLeave);
    home.addEventListener("focusout", onFocusOut);

    return () => {
      left = true;
      window.removeEventListener("load", whenIdle);
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else clearTimeout(idle);
      able.removeEventListener("change", onAble);
      theme.disconnect();
      home.removeEventListener("pointerover", onOver);
      home.removeEventListener("focusin", onOver);
      home.removeEventListener("pointerleave", onLeave);
      home.removeEventListener("focusout", onFocusOut);
      stop();
    };
  }, []);

  return (
    <div ref={root} className="home">
      {children}
    </div>
  );
}
