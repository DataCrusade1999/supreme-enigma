import type { ReactNode } from "react";
import NextLink from "next/link";
import { Link } from "@datacrusade1999/riso-tape/react";
import { PageTitle } from "./PageTitle";
import "./pages.css";

/** Around everything on an inner page: bands from edge to edge, and the last one
 * reaches the footer. */
export function PageBands({ children }: { children: ReactNode }) {
  return <div className="page-bands">{children}</div>;
}

/** The title and the first words, beside a drawing on the quay, or in the sea
 * with `afloat`. `low` is for a page to read, where the text comes sooner. */
export function PageTop({
  title,
  drawing,
  afloat = false,
  low = false,
  back,
  children,
}: {
  title: string;
  drawing: ReactNode;
  afloat?: boolean;
  low?: boolean;
  back?: { href: string; label: string };
  children?: ReactNode;
}) {
  return (
    <div className="page-top" data-afloat={afloat || undefined} data-low={low || undefined}>
      <div className="page-words">
        {back ? (
          <Link asChild nav>
            <NextLink href={back.href}>{back.label}</NextLink>
          </Link>
        ) : null}
        <PageTitle>{title}</PageTitle>
        {children}
      </div>
      <div aria-hidden="true" className="page-drawing">
        {drawing}
      </div>
    </div>
  );
}

/**
 * A section in one of the site's colours: `plain` is white by day and pale blue by
 * night, `strong` black by day and white by night, `sheet` white in both. riso-tape
 * works out its colours again at data-theme, so they follow the band's.
 */
export function PageBand({
  kind = "plain",
  title,
  titleId,
  className = "",
  children,
}: {
  kind?: "plain" | "strong" | "yellow" | "sheet";
  title?: string;
  titleId?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`band page-band page-${kind} ${className}`} data-theme="light">
      {title ? (
        <h2 id={titleId} className="band-title">
          {title}
        </h2>
      ) : null}
      {children}
    </section>
  );
}
