import { Title } from "@datacrusade1999/riso-tape/react";

/** The h1 of a page on paper: riso-tape's title with the site's two inks behind it. */
export function PageTitle({ children }: { children: string }) {
  return (
    <Title look="layered" className="site-title">
      {children}
    </Title>
  );
}
