import { Title } from "@datacrusade1999/riso-tape/react";

/** The h1 of a page on paper. riso-tape's own second ink is off: the site's two
 * are a shadow in globals.css, because Title takes no other colours for them. */
export function PageTitle({ children }: { children: string }) {
  return (
    <Title plain className="site-title">
      {children}
    </Title>
  );
}
