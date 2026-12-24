import type { ComponentProps } from "react";
import { MDXRemote } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";

/** What a post's elements become where the plain one won't do. Code and tables
 * scroll by themselves, and the keyboard has to reach them for that. */
export const elements = {
  // The page's title is its h1.
  h1: (props: ComponentProps<"h2">) => <h2 {...props} />,
  pre: (props: ComponentProps<"pre">) => <pre tabIndex={0} {...props} />,
  table: (props: ComponentProps<"table">) => (
    <div tabIndex={0} className="prose-table">
      <table {...props} />
    </div>
  ),
};

/** Keystatic writes tables and struck-out text the way GitHub does. */
export function Markdown({ source }: { source: string }) {
  return (
    <MDXRemote
      source={source}
      components={elements}
      options={{ mdxOptions: { remarkPlugins: [remarkGfm] } }}
    />
  );
}
