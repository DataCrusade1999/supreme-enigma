import type { ReactNode } from "react";
import { Title } from "@datacrusade1999/riso-tape/react";
import { PATTERNS, type BannerTool } from "./patterns";
import { ToolScene } from "./ToolScene";
import { artStyle } from "./art";

const GROUND: Record<BannerTool, "green" | "yellow" | "red" | "site"> = {
  dns: "green",
  vpn: "green",
  "news-desk": "yellow",
  "money-planner": "yellow",
  "bgm-looper": "red",
  // Yellow by day, white by night.
  "access-admin": "site",
  "resume-admin": "site",
  "newsletter-admin": "site",
};

/** The top of a tool's page. It works on the server and inside a dashboard,
 * whose latest state belongs in it. */
export function ToolBanner({
  tool,
  title,
  lead,
  children,
}: {
  tool: BannerTool;
  title: string;
  lead?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`band tool-band tool-banner tool-${GROUND[tool]}`} data-theme="light" data-tool={tool}>
      <div className="tool-banner-words">
        <Title size="heading" plain className="site-title">
          {title}
        </Title>
        {lead ? <p>{lead}</p> : null}
        {children}
      </div>
      <div aria-hidden="true" className="tool-banner-art">
        <svg
          viewBox="0 0 640 300"
          preserveAspectRatio="xMaxYMax slice"
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
        >
          {PATTERNS[tool]}
        </svg>
        <span className="tool-banner-disc" />
        {/* On white in both modes, so always the day's picture. */}
        <span className="tool-still tool-banner-object" style={artStyle(tool, "day")} data-look="0">
          <ToolScene view={{ tools: [tool] }} byDay />
        </span>
      </div>
    </div>
  );
}
