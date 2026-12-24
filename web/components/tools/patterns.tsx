import type { ReactNode } from "react";
import type { ToolId } from "../../lib/route-gate";

const times = (count: number, draw: (i: number) => ReactNode) => Array.from({ length: count }, (_, i) => draw(i));

/** Two decimals, so the server and the browser write the same number. */
const at = (n: number) => n.toFixed(2);

export type BannerTool = Exclude<ToolId, "hub" | "keystatic">;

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
  // A track's waveform.
  "bgm-looper": times(27, (i) => {
    const height = 40 + 200 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.45));
    return <path key={i} d={`M${20 + i * 24} ${at(150 - height / 2)}v${at(height)}`} strokeWidth="9" />;
  }),
  // Keyholes.
  "access-admin": times(5, (row) =>
    times(9, (i) => (
      <g
        key={`${row}-${i}`}
        transform={`translate(${36 + i * 74 + (row % 2) * 37} ${34 + row * 62})`}
        fill="currentColor"
        stroke="none"
      >
        <circle r="11" />
        <path d="M-5 5h10l5 24h-20z" />
      </g>
    )),
  ),
  // A list with its headings filled in.
  "resume-admin": times(9, (i) => (
    <g key={i}>
      <rect
        x={20 + (i % 3) * 8}
        y={14 + i * 32}
        width="16"
        height="16"
        fill={i % 3 ? "none" : "currentColor"}
      />
      <path d={`M${62 + (i % 3) * 8} ${22 + i * 32}H${600 - ((i * 5) % 4) * 60}`} strokeWidth="5" />
    </g>
  )),
  // The edge of an airmail envelope.
  "newsletter-admin": times(15, (i) => (
    <path key={i} d={`M${10 + i * 52} 310L${130 + i * 52} -10`} strokeWidth="13" />
  )),
};
