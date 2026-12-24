import type { ReactNode } from "react";

/**
 * A full-width section of a tool page. "main" is white by day and pale blue by
 * night, "strong" black by day and white by night, "sheet" white in both, "ground"
 * the page itself.
 *
 * data-theme makes riso-tape work out its colours again here, from the ones
 * tools.css gives the section. It says "light" in every section: which mode the
 * page is in isn't known on the server, and tools.css sets whatever differs.
 */
export function Band({
  kind = "main",
  children,
}: {
  kind?: "main" | "strong" | "sheet" | "ground";
  children: ReactNode;
}) {
  return (
    <div className={`band tool-band tool-${kind}`} data-theme="light">
      {children}
    </div>
  );
}

/** A framed sheet inside a section. */
export function Card({
  kind = "sheet",
  className = "",
  children,
}: {
  kind?: "sheet" | "yellow";
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`band tool-band tool-card tool-${kind} ${className}`} data-theme="light">
      {children}
    </div>
  );
}

/** A named part of a page. */
export function Section({
  label,
  aside,
  className = "",
  children,
}: {
  label: string;
  /** Beside the heading. */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={label} className={`flex min-w-0 flex-col gap-5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <h2 className="tool-heading">{label}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Names and values, in two columns. */
export function Facts({ children }: { children: ReactNode }) {
  return <dl className="tool-facts">{children}</dl>;
}

export function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}
