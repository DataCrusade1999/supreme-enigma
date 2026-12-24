import type { Page } from "@playwright/test";

/** The scripts that hold a 3D scene, told by a name in its shader. */
export async function watchFor3D(page: Page) {
  const found: string[] = [];
  page.on("response", async (response) => {
    if (response.request().resourceType() !== "script") return;
    const body = await response.text().catch(() => "");
    if (body.includes("uParts[")) found.push(response.url());
  });
  return found;
}

// A desktop that qualifies on any machine, macOS runners with three cores
// included, and a handle on the scene's WebGL context.
export async function asDesktop(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "hardwareConcurrency", { value: 8 });
    Object.defineProperty(navigator, "deviceMemory", { value: 8 });
    const contexts: WebGL2RenderingContext[] = [];
    Object.assign(window, { contexts, shift: 0 });
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      const context = (getContext as (...a: unknown[]) => unknown).apply(this, args);
      if (args[0] === "webgl2" && context) contexts.push(context as WebGL2RenderingContext);
      return context;
    } as typeof getContext;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        (window as unknown as { shift: number }).shift += (entry as unknown as { value: number }).value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

/** What a browser does to a page's 3D when the graphics card needs its memory. */
export async function loseWebGL(page: Page) {
  await page.evaluate(() => {
    const { contexts } = window as unknown as { contexts: WebGL2RenderingContext[] };
    contexts.at(-1)!.getExtension("WEBGL_lose_context")!.loseContext();
  });
}
