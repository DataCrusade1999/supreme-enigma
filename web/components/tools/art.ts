import type { CSSProperties } from "react";

/** The still picture of an object, for each mode. tools.css shows the right one. */
export function artStyle(name: string, always?: "day"): CSSProperties {
  // In /art and not /tools, which needs a sign-in.
  return {
    "--art-day": `url(/art/${name}-day.webp)`,
    "--art-night": `url(/art/${name}-${always ?? "night"}.webp)`,
  } as CSSProperties;
}
