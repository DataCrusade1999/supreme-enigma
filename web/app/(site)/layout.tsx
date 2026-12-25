import { SkipLink } from "@datacrusade1999/riso-tape/react";
import { CommandBar } from "../../components/site/CommandBar";
import { Paper } from "../../components/site/Paper";
import { SiteFooter } from "../../components/site/SiteFooter";
import { SiteHeader } from "../../components/site/SiteHeader";

// The tools and the door (/login) sit outside this group and get their command
// bar from ToolFrame.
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
