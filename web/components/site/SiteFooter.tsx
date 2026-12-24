import NextLink from "next/link";
import { Link } from "@datacrusade1999/riso-tape/react";

const REPO = "https://github.com/DataCrusade1999/supreme-enigma";

export function SiteFooter() {
  return (
    <footer className="site-footer flex flex-wrap items-center justify-between gap-x-8 gap-y-2 px-(--site-gutter) py-8">
      <p>© {new Date().getFullYear()} Ashutosh Pandey</p>
      <p>
        Printed with <Link href="https://riso-tape.ashutosh-pandey.is-a.dev/">riso-tape</Link>
      </p>
      <p className="flex flex-wrap gap-x-6">
        <Link href={REPO}>Source</Link>
        <Link href={`${REPO}/blob/main/CHANGELOG.md`}>Changelog</Link>
        <Link asChild>
          <NextLink href="/login">Sign in</NextLink>
        </Link>
      </p>
    </footer>
  );
}
