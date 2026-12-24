"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { keepScene } from "../site/keep-scene";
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

    // What the mouse or the keyboard is on: a project moves the camera to its
    // building, a step sends the ship to its buoy.
    const aim = (target: EventTarget | null, scene: HarbourScene | null = kept.scene()) => {
      const at = target instanceof Element ? target : null;
      const project = at?.closest<HTMLElement>("[data-look]")?.dataset.look;
      const step = at?.closest<HTMLElement>("[data-sail]")?.dataset.sail;
      scene?.look(Number(project ?? -1));
      scene?.sail(Number(step ?? LAST_STEP));
    };
    const kept = keepScene<HarbourScene>({
      load: async () => {
        const { mountHarbour } = await import("./harbour/scene");
        return (mode, onLost) =>
          mountHarbour({
            harbour: home.querySelector<HTMLCanvasElement>('[data-view="harbour"]')!,
            voyage: home.querySelector<HTMLCanvasElement>('[data-view="voyage"]')!,
            words: home.querySelector<HTMLElement>("[data-words]")!,
            mode,
            onReady: () => (home.dataset.scene = "on"),
            onLost,
          });
      },
      onStart: (scene) =>
        aim(home.querySelector("[data-look]:hover, [data-sail]:hover") ?? document.activeElement, scene),
      onStop: () => delete home.dataset.scene,
    });

    const onOver = (event: Event) => aim(event.target);
    const onLeave = () => aim(document.activeElement);
    const onFocusOut = (event: FocusEvent) => aim(event.relatedTarget);
    home.addEventListener("pointerover", onOver);
    home.addEventListener("focusin", onOver);
    home.addEventListener("pointerleave", onLeave);
    home.addEventListener("focusout", onFocusOut);

    return () => {
      home.removeEventListener("pointerover", onOver);
      home.removeEventListener("focusin", onOver);
      home.removeEventListener("pointerleave", onLeave);
      home.removeEventListener("focusout", onFocusOut);
      kept.leave();
    };
  }, []);

  return (
    <div ref={root} className="home">
      {children}
    </div>
  );
}
