"use client";

import { useEffect, useRef, useState } from "react";
import { keepScene } from "../site/keep-scene";
import type { ToolSceneHandle, View } from "./scene/mount";

/**
 * The moving 3D view over a still picture, inside the picture's element. The
 * page is complete without it. Anything with `data-look` wakes the object of
 * that number while the mouse or the keyboard is on it.
 */
export function ToolScene({ view, byDay = false }: { view: View; byDay?: boolean }) {
  const host = useRef<HTMLSpanElement>(null);
  const [on, setOn] = useState(false);
  const drawn = JSON.stringify(view);

  useEffect(() => {
    const kept = keepScene<ToolSceneHandle>({
      load: async () => {
        const { mountToolScene } = await import("./scene/mount");
        return (mode, onLost) => {
          const scene = mountToolScene({
            host: host.current!,
            view: JSON.parse(drawn) as View,
            mode: byDay ? "day" : mode,
            onReady: () => setOn(true),
            onLost,
          });
          return byDay ? { ...scene, setMode() {} } : scene;
        };
      },
      onStop: () => setOn(false),
    });

    const look = (target: EventTarget | null) => {
      const at = target instanceof Element ? target.closest<HTMLElement>("[data-look]") : null;
      kept.scene()?.look(Number(at?.dataset.look ?? -1));
    };
    const onOver = (event: Event) => look(event.target);
    const onFocusOut = (event: FocusEvent) => look(event.relatedTarget);
    document.addEventListener("pointerover", onOver);
    document.addEventListener("focusin", onOver);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("focusin", onOver);
      document.removeEventListener("focusout", onFocusOut);
      kept.leave();
    };
  }, [drawn, byDay]);

  return <span ref={host} aria-hidden="true" className="tool-scene" data-on={on || undefined} />;
}
