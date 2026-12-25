import { TOOLS, type ToolId } from "../route-gate";

export type PageId = "home" | "projects" | "blog" | "newsletter" | "resume" | "about" | "contact" | "hub";

/** What the command bar lists. One without an `href` is the light and dark switch. */
export type Command =
  | { id: PageId; label: string; group: string; keywords?: string[]; href: string }
  | { id: Exclude<ToolId, "hub">; label: string; group: string; keywords: string[]; href: string; kind: string }
  | { id: "theme"; label: string; group: string; keywords: string[]; href?: undefined };

/** The rows in order. A tool page puts the tools first, under riso-tape's own
 * heading for them. A public page puts them last and says that they need a
 * sign-in: it is served from the cache and can't know who is reading. */
export function commands({ onToolPage, dark }: { onToolPage: boolean; dark: boolean }): Command[] {
  const pages = [
    { id: "home", label: "Home", href: "/" },
    { id: "projects", label: "Projects", href: "/projects" },
    ...(process.env.HAS_POSTS ? [{ id: "blog", label: "Blog", href: "/blog" } as const] : []),
    { id: "newsletter", label: "Newsletter", href: "/newsletter" },
    { id: "resume", label: "Resume", href: "/resume", keywords: ["cv"] },
    { id: "about", label: "About", href: "/about" },
    { id: "contact", label: "Contact", href: "/contact", keywords: ["email"] },
    { id: "hub", label: "Tools", href: "/tools" },
  ] as const;

  return [
    ...pages.map((page) => ({ ...page, keywords: "keywords" in page ? [...page.keywords] : [], group: "Pages" })),
    {
      id: "theme",
      label: `Switch to ${dark ? "day" : "night"} mode`,
      group: "Actions",
      keywords: ["theme", "light", "dark"],
    },
    ...TOOLS.map((tool) => ({
      id: tool.id as Exclude<ToolId, "hub">,
      label: tool.name,
      group: onToolPage ? "Tools" : "Behind sign-in",
      keywords: [tool.kind],
      href: tool.href,
      kind: tool.kind,
    })),
  ];
}
