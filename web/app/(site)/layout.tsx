import { SkipLink } from "@datacrusade1999/riso-tape/react";
import { CommandBar } from "../../components/site/CommandBar";
import { Paper } from "../../components/site/Paper";
import { SiteFooter } from "../../components/site/SiteFooter";
import { SiteHeader } from "../../components/site/SiteHeader";

// CommandBar (and the ⌘K shortcut) is intentionally scoped to the public
// portfolio pages in this route group, not site-wide — the gated tools have
// their own layout and aren't meant to inherit this secondary nav path. See
// docs/superpowers/specs/2026-08-04-portfolio-terminal-layer-design.md §7.
//
// /login is the one exception and renders its own <CommandBar /> directly: it
// sits outside this group but is a public page, and with no SiteHeader the
// shortcut is the only way off it besides the wordmark. The gated pages behind
// it still don't get one.
export default function SiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="site-page flex min-h-screen flex-col">
        <SkipLink targetId="content" />
        <Paper />
        <SiteHeader />
        <main id="content" tabIndex={-1} className="w-full flex-1 px-(--site-gutter) pt-8 pb-20">
          {children}
        </main>
        <SiteFooter />
      </div>
      <CommandBar />
    </>
  );
}
