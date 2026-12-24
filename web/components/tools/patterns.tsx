import type { ReactNode } from "react";
import type { ToolId } from "../../lib/route-gate";

const times = (count: number, draw: (i: number) => ReactNode) => Array.from({ length: count }, (_, i) => draw(i));

/** Two decimals, so the server and the browser write the same number. */
const at = (n: number) => n.toFixed(2);

export type BannerTool = Extract<ToolId, "dns" | "vpn" | "news-desk" | "money-planner">;

/** A line pattern for each tool's banner, in a 640 by 300 box. */
export const PATTERNS: Record<BannerTool, ReactNode> = {
  // The lines of a globe around the object.
  dns: (
    <>
      {[210, 265, 325, 390].map((r) => (
        <circle key={r} cx="401" cy="300" r={r} />
      ))}
      {times(13, (i) => {
        const angle = Math.PI * (1 + i / 12);
        const [x, y] = [Math.cos(angle), Math.sin(angle)];
        return (
          <path
            key={i}
            d={`M${at(401 + 210 * x)} ${at(300 + 210 * y)}L${at(401 + 390 * x)} ${at(300 + 390 * y)}`}
          />
        );
      })}
    </>
  ),
  // Traffic.
  vpn: times(8, (i) => (
    <path
      key={i}
      d={`M${(i % 2) * 34} ${24 + i * 36}H640`}
      strokeWidth={i % 3 ? 5 : 11}
      strokeDasharray={i % 2 ? "46 22" : "110 26"}
    />
  )),
  // Savings on their way up to a price.
  "money-planner": (
    <>
      {times(13, (i) => (
        <path key={i} d={`M${34 + i * 48} 300V${270 - i * 19}`} strokeWidth="20" />
      ))}
      <path d="M0 34H640" strokeDasharray="16 12" />
    </>
  ),
  // Columns of print.
  "news-desk": times(4, (column) =>
    times(10, (i) => (
      <path
        key={`${column}-${i}`}
        d={`M${20 + column * 158} ${22 + i * 28}h${i === 9 ? 70 : 134 - ((i * 7 + column * 5) % 4) * 9}`}
        strokeWidth={i === 0 ? 14 : 5}
      />
    )),
  ),
};
