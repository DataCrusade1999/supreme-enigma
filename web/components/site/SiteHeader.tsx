"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { Link } from "@datacrusade1999/riso-tape/react";
import { ThemeToggle } from "./ThemeToggle";

const NAV_LINKS = [
  { href: "/projects", label: "Projects" },
  { href: "/blog", label: "Blog" },
  { href: "/newsletter", label: "Newsletter" },
  { href: "/resume", label: "Resume" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

// Built from riso-tape's Link rather than its SiteHeader, which hides the
// controls beside the links on a phone unless there are only two or three links.
export function SiteHeader() {
  const pathname = usePathname() ?? "";

  function current(href: string) {
    if (pathname === href) return "page";
    return pathname.startsWith(`${href}/`) ? "true" : undefined;
  }

  return (
    <header className="flex [reading-flow:flex-visual] flex-wrap items-center gap-x-7 gap-y-2 px-(--site-gutter) py-3 text-lg font-bold">
      {pathname === "/" ? null : (
        <NextLink href="/" className="inline-flex min-h-11 items-center text-xl font-extrabold">
          Ashutosh Pandey
        </NextLink>
      )}
      {/* Below `md`, except on the home page, which has no name here, the links
       * take the row under the name and the switch;
       * reading-flow makes the Tab key follow, in browsers that support it. */}
      <nav
        aria-label="Primary"
        className={`flex flex-wrap gap-x-6 md:gap-x-7 ${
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
