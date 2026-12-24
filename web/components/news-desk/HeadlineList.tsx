import { Link } from "@datacrusade1999/riso-tape/react";
import { formatAge } from "../../lib/news-desk/format";
import type { Headline } from "../../lib/news-desk/types";

export function HeadlineList({ headlines, now }: { headlines: Headline[]; now: Date }) {
  return (
    <ul aria-label="Headlines" className="tool-list tool-list-thin">
      {headlines.map((headline) => (
        <li key={headline.id} className="flex flex-col gap-1.5">
          {headline.tag !== "Untagged" && headline.tag !== "Drop" && (
            <p className="text-base font-bold">{headline.tag}</p>
          )}
          <h2 className="text-xl leading-snug font-bold">
            <Link inline href={headline.url} target="_blank" rel="noopener noreferrer">
              {headline.title}
            </Link>
          </h2>
          {headline.summary && <p>{headline.summary}</p>}
          <p className="tool-note">
            {headline.source}, {formatAge(headline.publishedAt, now)}
          </p>
        </li>
      ))}
    </ul>
  );
}
