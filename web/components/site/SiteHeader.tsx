"use client";

import { useEffect, useRef } from "react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { Link } from "@datacrusade1999/riso-tape/react";
import { ThemeToggle } from "./ThemeToggle";

const NAV_LINKS = [
  { href: "/projects", label: "Projects" },
  ...(process.env.HAS_POSTS ? [{ href: "/blog", label: "Blog" }] : []),
  { href: "/newsletter", label: "Newsletter" },
  { href: "/resume", label: "Resume" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

// Built from riso-tape's Link rather than its SiteHeader, which hides the
// controls beside the links on a phone unless there are only two or three links.
export function SiteHeader() {
  const path = usePathname() ?? "";
  // On Vercel, a page that refreshes itself (`revalidate`) is told that "/" is
  // "/index" (#741).
  const pathname = path === "/index" ? "/" : path;
  const nav = useRef<HTMLElement>(null);

  // On a phone the links are one row that scrolls sideways: bring the marked
  // one into it.
  useEffect(() => {
    const marked = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (marked) nav.current!.scrollLeft = marked.offsetLeft - nav.current!.clientWidth / 2;
  }, [pathname]);

  function current(href: string) {
    if (pathname === href) return "page";
    return pathname.startsWith(`${href}/`) ? "true" : undefined;
  }

  return (
    <header className="site-header flex [reading-flow:flex-visual] flex-wrap items-center gap-x-4 px-(--site-gutter) py-3 text-lg font-bold md:gap-x-6 md:py-4 lg:gap-x-10">
      {pathname === "/" ? null : (
        <NextLink href="/" className="inline-flex min-h-12 items-center text-xl font-extrabold">
          Ashutosh Pandey
        </NextLink>
      )}
      {/* Below `md`, except on the home page, which has no name here, the links
       * take the row under the name and the switch;
       * reading-flow makes the Tab key follow, in browsers that support it. */}
      <nav
        aria-label="Primary"
        ref={nav}
        className={`relative flex gap-x-5 whitespace-nowrap max-md:[scrollbar-width:none] max-md:overflow-x-auto max-md:py-1 max-md:text-base md:gap-x-5 lg:gap-x-9 ${
          pathname === "/" ? "min-w-0 flex-1" : "max-md:order-last max-md:w-full"
        }`}
      >
        {NAV_LINKS.map(({ href, label }) => (
          <Link key={href} asChild nav>
            <NextLink href={href} aria-current={current(href)}>
              {label}
            </NextLink>
          </Link>
        ))}
      </nav>
      <div className="ml-auto">
        <ThemeToggle />
      </div>
    </header>
  );
}
