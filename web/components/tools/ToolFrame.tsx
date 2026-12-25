import type { ReactNode } from "react";
import NextLink from "next/link";
import { Link, SkipLink } from "@datacrusade1999/riso-tape/react";
import { CommandBar } from "../site/CommandBar";
import { Paper } from "../site/Paper";
import { ThemeToggle } from "../site/ThemeToggle";
import type { ToolId } from "../../lib/route-gate";
import "./tools.css";

/**
 * The page around a tool: paper, header and command bar. The tool pages sit
 * outside the (site) group, so they get no SiteHeader and no footer.
 */
export function ToolFrame({
  tool,
  hub = false,
  bare = false,
  children,
}: {
  tool?: ToolId;
  hub?: boolean;
  /** The pages with the door: no link to the tools, and a header that stays pale by night. */
  bare?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <div className="site-page tool-page flex min-h-screen flex-col" data-tool={tool}>
        <SkipLink targetId="content" />
        <Paper />
        <header
          data-pale={bare || undefined}
          className="site-header flex items-center gap-x-4 px-(--site-gutter) py-3 text-lg font-bold md:gap-x-10 md:py-4"
        >
          {bare ? (
            <div aria-hidden="true" className="tool-header-light">
              <div className="tool-light" />
            </div>
          ) : null}
          <NextLink href="/" className="inline-flex min-h-12 items-center text-xl leading-tight font-extrabold">
            Ashutosh Pandey
          </NextLink>
          {bare ? null : (
            <Link asChild nav>
              <NextLink href="/tools" aria-current={hub ? "page" : undefined}>
                Tools
              </NextLink>
            </Link>
          )}
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>
        <main id="content" tabIndex={-1} className="flex w-full flex-1 flex-col">
          {children}
        </main>
      </div>
      <CommandBar onToolPage={!bare} />
    </>
  );
}
