import NextLink from "next/link";
import { PageBand } from "../site/PageTop";
import { longDate } from "../../lib/site/entries";
import { Tags } from "./Tags";
import "./reading.css";

export type ListedEntry = {
  slug: string;
  title: string;
  date: string | null;
  summary: string;
  tags?: readonly string[];
};

function Words({ path, entry }: { path: string; entry: ListedEntry }) {
  return (
    <>
      <h2>
        <NextLink href={`${path}/${entry.slug}`}>{entry.title}</NextLink>
      </h2>
      <p>{entry.summary}</p>
    </>
  );
}

/** Posts or issues, newest first: the newest in yellow, the others in rows under
 * it. Straight inside PageBands. */
export function EntryList({ path, entries }: { path: "/blog" | "/newsletter"; entries: ListedEntry[] }) {
  const [newest, ...others] = entries;
  if (!newest) return null;
  return (
    <>
      <PageBand kind="yellow">
        <article className="entry entry-newest">
          <p className="entry-date">{newest.date ? longDate(newest.date) : null}</p>
          <div>
            <Words path={path} entry={newest} />
            <Tags tags={newest.tags} />
          </div>
        </article>
      </PageBand>
      {others.length > 0 ? (
        <PageBand>
          <ul className="entry-rows">
            {others.map((entry) => (
              <li key={entry.slug} className="entry">
                <p className="entry-date">{entry.date ? longDate(entry.date) : null}</p>
                <div>
                  <Words path={path} entry={entry} />
                </div>
                <Tags tags={entry.tags} />
              </li>
            ))}
          </ul>
        </PageBand>
      ) : null}
    </>
  );
}
