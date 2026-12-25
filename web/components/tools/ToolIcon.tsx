import type { ReactNode } from "react";
import type { ToolId } from "../../lib/route-gate";
import "./tool-art.css";

// The hub lists the tools and has no picture of its own.
const ICONS: Record<Exclude<ToolId, "hub">, ReactNode> & { hub?: ReactNode } = {
  "bgm-looper": (
    <>
      <circle cx="42" cy="32" r="21" fill="var(--art-fill)" stroke="var(--art-line)" strokeWidth="4" />
      <circle cx="42" cy="32" r="7" fill="var(--art-second)" />
      <path d="M74 32h6M86 20v24M96 26v12M106 14v36M116 24v16M126 30v4" stroke="var(--art-line)" strokeWidth="5" />
    </>
  ),
  "resume-admin": (
    <>
      <rect x="44" y="6" width="42" height="52" fill="var(--art-fill)" stroke="var(--art-line)" strokeWidth="4" />
      <path d="M53 20h24M53 30h24M53 40h14" stroke="var(--art-line)" strokeWidth="4" />
      <rect x="78" y="38" width="22" height="22" fill="var(--art-second)" />
    </>
  ),
  "newsletter-admin": (
    <>
      <rect x="38" y="12" width="66" height="42" fill="var(--art-fill)" stroke="var(--art-line)" strokeWidth="4" />
      <path d="M38 14l33 24 33-24" fill="none" stroke="var(--art-line)" strokeWidth="4" />
      <circle cx="104" cy="14" r="10" fill="var(--art-second)" />
    </>
  ),
  "money-planner": (
    <>
      <path d="M34 54h76" stroke="var(--art-line)" strokeWidth="4" />
      <rect x="42" y="38" width="13" height="14" fill="var(--art-second)" />
      <rect x="62" y="28" width="13" height="24" fill="var(--art-second)" />
      <rect x="82" y="12" width="13" height="40" fill="var(--art-line)" />
      <path d="M32 18h76" stroke="var(--art-line)" strokeWidth="3" strokeDasharray="7 6" />
    </>
  ),
  "news-desk": (
    <>
      <rect x="36" y="8" width="68" height="48" fill="var(--art-fill)" stroke="var(--art-line)" strokeWidth="4" />
      <rect x="45" y="17" width="22" height="18" fill="var(--art-second)" />
      <path d="M75 19h20M75 29h20M45 44h50" stroke="var(--art-line)" strokeWidth="4" />
    </>
  ),
  keystatic: (
    <>
      <rect x="34" y="12" width="58" height="42" fill="var(--art-fill)" stroke="var(--art-line)" strokeWidth="4" />
      <path d="M44 25h30M44 35h20" stroke="var(--art-line)" strokeWidth="4" />
      <path d="M76 44l26-32 10 8-26 32-13 5z" fill="var(--art-second)" stroke="var(--art-line)" strokeWidth="3" />
    </>
  ),
  vpn: (
    <>
      <path d="M20 32h26M96 32h28" stroke="var(--art-line)" strokeWidth="4" strokeDasharray="7 5" />
      <path d="M71 5l25 9v17c0 15-10 24-25 29-15-5-25-14-25-29V14z" fill="var(--art-fill)" stroke="var(--art-line)" strokeWidth="4" />
      <circle cx="71" cy="27" r="7" fill="var(--art-second)" />
      <path d="M71 30v14" stroke="var(--art-second)" strokeWidth="7" />
    </>
  ),
  dns: (
    <>
      <circle cx="71" cy="32" r="24" fill="var(--art-fill)" stroke="var(--art-line)" strokeWidth="4" />
      <path d="M47 32h48M71 8c-15 14-15 34 0 48M71 8c15 14 15 34 0 48" fill="none" stroke="var(--art-line)" strokeWidth="3.5" />
      <rect x="88" y="38" width="22" height="22" fill="var(--art-second)" />
      <path d="M94 44l10 10M104 44l-10 10" stroke="var(--art-line)" strokeWidth="4" />
    </>
  ),
  "access-admin": (
    <>
      <circle cx="52" cy="32" r="17" fill="var(--art-fill)" stroke="var(--art-line)" strokeWidth="5" />
      <circle cx="52" cy="32" r="5" fill="var(--art-second)" />
      <path d="M69 32h46M103 32v14M91 32v10" stroke="var(--art-line)" strokeWidth="6" />
    </>
  ),
};

/** The strip on top of a tool's card: its flat drawing and what kind of tool
 * it is, in that kind's colour. */
export function ToolIcon({ tool, kind }: { tool: ToolId; kind: string }) {
  return (
    <span className="tool-icon tool-art" data-tool={tool} data-kind={kind}>
      <svg aria-hidden="true" viewBox="0 0 142 64" width="160" height="72" fill="none">
        {ICONS[tool]}
      </svg>
      <span>{kind}</span>
    </span>
  );
}

/** The same drawing without the strip, for a row in the command bar. */
export function ToolArt({ tool, kind }: { tool: ToolId; kind: string }) {
  return (
    <svg viewBox="13 0 116 64" fill="none" className="command-art tool-art" data-tool={tool} data-kind={kind}>
      {ICONS[tool]}
    </svg>
  );
}
