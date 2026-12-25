import type { ReactNode } from "react";
import type { PageId } from "../../lib/site/commands";

const INK = "var(--site-ink)";
const RED = "var(--site-red)";
const YELLOW = "var(--site-yellow)";
const PAPER = "var(--site-paper)";
const GREEN = "var(--site-green)";

const quay = (
  <>
    <path d="M0 54h116v10H0z" fill={GREEN} />
    <path d="M0 50h116v5H0z" fill={INK} />
  </>
);

// The drawings at the top of the pages, cut down to what reads at 26px high.
const ART: Record<PageId | "theme", ReactNode> = {
  home: (
    <>
      {quay}
      <path d="M34 50l4-34h14l4 34z" fill={RED} />
      <path d="M37 25h16l1 8H36zM35 40h20l1 7H34z" fill={PAPER} />
      <path d="M33 13h24v5H33zM38 5h14v9H38z" fill={INK} />
      <path d="M66 32h24v18H66zM62 33l8-9h16l8 9z" fill={INK} />
      <path d="M74 38h8v7h-8z" fill={YELLOW} />
    </>
  ),
  projects: (
    <>
      {quay}
      <path d="M24 50l5-38h7l5 38" fill="none" stroke={RED} strokeWidth="5" />
      <path d="M14 11h88" stroke={INK} strokeWidth="6" />
      <path d="M82 12v14" stroke={INK} strokeWidth="3" />
      <path d="M64 25h36v16H64z" fill={YELLOW} stroke={INK} strokeWidth="4" />
    </>
  ),
  blog: (
    <>
      {quay}
      <path d="M32 50V12M84 50V12" stroke={INK} strokeWidth="6" />
      <path d="M26 10h64v30H26z" fill={RED} stroke={INK} strokeWidth="4" />
      <path d="M36 17h16v16H36zM60 17h20v7H60zM60 28h20v6H60z" fill={PAPER} />
    </>
  ),
  newsletter: (
    <>
      <g transform="rotate(-14 58 36)">
        <path d="M22 24h48q6 0 10 5h14v14H80q-4 5-10 5H22q-5 0-5-6V30q0-6 5-6z" fill={PAPER} stroke={INK} strokeWidth="4" />
        <path d="M92 28h9v16h-9z" fill={RED} />
        <path d="M30 29h28v14H30z" fill={YELLOW} stroke={INK} strokeWidth="3" />
        <path d="M30 29l14 8 14-8" fill="none" stroke={INK} strokeWidth="3" />
      </g>
      <path d="M0 48q14.5-6 29 0t29 0 29 0 29 0v16H0z" fill={GREEN} />
    </>
  ),
  resume: (
    <>
      {quay}
      <path d="M40 50l6-12M76 50l-6-12" stroke={INK} strokeWidth="5" />
      <path d="M26 6h64v34H26z" fill={PAPER} stroke={INK} strokeWidth="4" />
      <path d="M34 32q10-16 22-8t16-4" fill="none" stroke={INK} strokeWidth="3" strokeDasharray="5 4" />
      <path d="M72 12l10 10M82 12L72 22" stroke={RED} strokeWidth="4" />
    </>
  ),
  about: (
    <>
      <path d="M32 24h14v14H32zM62 24h14v14H62z" fill={RED} />
      <path d="M47 24h14v14H47zM47 9h14v14H47z" fill={YELLOW} />
      <path d="M81 12h15v26H81z" fill={PAPER} stroke={INK} strokeWidth="3" />
      <path d="M14 39h92L94 58H26z" fill={INK} />
      <path d="M0 53q14.5-5 29 0t29 0 29 0 29 0v11H0z" fill={GREEN} />
    </>
  ),
  contact: (
    <>
      {quay}
      <path d="M42 50V18q0-13 16-13t16 13v32z" fill={RED} />
      <path d="M38 16h40v6H38zM47 28h22v5H47z" fill={INK} />
      <path d="M50 37h16v8H50z" fill={PAPER} />
    </>
  ),
  hub: (
    <>
      {quay}
      <path d="M44 6h32v44H44z" fill={YELLOW} stroke={INK} strokeWidth="4" />
      <path d="M44 6L26 12v44l18-6z" fill={RED} stroke={INK} strokeWidth="4" />
      <path d="M36 28v7" stroke={INK} strokeWidth="4" />
    </>
  ),
  theme: (
    <>
      <path d="M58 0h58v64H58z" fill={INK} />
      <path d="M58 14a18 18 0 0 0 0 36z" fill={YELLOW} />
      <path d="M58 14a18 18 0 0 1 0 36z" fill={PAPER} />
      <path d="M58 6V0M58 64v-6M34 32h-9M41 15l-6-6M41 49l-6 6" stroke={YELLOW} strokeWidth="4" />
    </>
  ),
};

/** A page's picture in the command bar, and the light and dark switch's. */
export function PageArt({ page }: { page: PageId | "theme" }) {
  return (
    <svg viewBox="0 0 116 64" className="command-art">
      {ART[page]}
    </svg>
  );
}
