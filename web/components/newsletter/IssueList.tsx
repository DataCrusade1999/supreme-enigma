import NextLink from "next/link";
import { Link } from "@datacrusade1999/riso-tape/react";

export type IssueListItem = {
  slug: string;
  title: string;
  date: string;
  summary: string;
};

export function IssueList({ issues }: { issues: IssueListItem[] }) {
  return (
    <ul className="mt-10 grid gap-10">
      {issues.map((issue) => (
        <li key={issue.slug}>
          <h2 className="text-[1.75rem] font-extrabold leading-tight">
            <Link asChild nav>
              <NextLink href={`/newsletter/${issue.slug}`}>{issue.title}</NextLink>
            </Link>
          </h2>
          <p className="tabular-nums">{issue.date}</p>
          <p className="mt-2 max-w-[60ch]">{issue.summary}</p>
        </li>
      ))}
    </ul>
  );
}
