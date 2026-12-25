import type { ReactNode } from "react";
import NextLink from "next/link";
import { Link } from "@datacrusade1999/riso-tape/react";
import { longDate, type Neighbour } from "../../lib/site/entries";
import { PERSON } from "../../lib/site/identity";
import { Bottle } from "../newsletter/Bottle";
import { SubscribeForm } from "../newsletter/SubscribeForm";
import { Lamp } from "../site/drawings";
import { JsonLd } from "../site/JsonLd";
import { PageBands, PageTop } from "../site/PageTop";
import { Tags } from "./Tags";
import "./reading.css";

const KINDS = {
  post: { path: "/blog", all: "All posts", more: "More posts", signUp: "New posts by email" },
  issue: { path: "/newsletter", all: "All issues", more: "More issues", signUp: "New issues by email" },
};

/** A post or an issue: its title beside a drawing, then the text on plain ground,
 * with its neighbours and the sign-up beside it. */
export function EntryPage({
  kind,
  title,
  date,
  tags,
  newer,
  older,
  children,
}: {
  kind: keyof typeof KINDS;
  title: string;
  date: string | null;
  tags?: readonly string[];
  newer: Neighbour | null;
  older: Neighbour | null;
  children: ReactNode;
}) {
  const { path, all, more, signUp } = KINDS[kind];
  const others = [
    { label: "Newer", entry: newer },
    { label: "Older", entry: older },
  ].flatMap(({ label, entry }) => (entry ? [{ label, ...entry }] : []));

  return (
    <PageBands>
      <JsonLd
        data={{ "@type": "BlogPosting", headline: title, author: PERSON, ...(date ? { datePublished: date } : {}) }}
      />
      <PageTop
        low
        title={title}
        back={{ href: path, label: all }}
        afloat={kind === "issue"}
        drawing={kind === "issue" ? <Bottle /> : <Lamp />}
      >
        {date ? (
          <p className="entry-date">
            {kind === "issue" ? "Emailed to subscribers on " : null}
            {longDate(date)}
          </p>
        ) : null}
        <Tags tags={tags} />
      </PageTop>
      <div className="band page-band page-plain read" data-theme="light">
        <article className="prose">{children}</article>
        <aside className="read-more">
          {others.length > 0 ? (
            <section className="neighbours">
              <h2>{more}</h2>
              <ul>
                {others.map((other) => (
                  <li key={other.slug}>
                    <p>{other.date ? `${other.label}, ${longDate(other.date)}` : other.label}</p>
                    <Link asChild nav>
                      <NextLink href={`${path}/${other.slug}`}>{other.title}</NextLink>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section className="signup" data-theme="light">
            <h2>{signUp}</h2>
            <SubscribeForm variant="card" />
          </section>
        </aside>
      </div>
    </PageBands>
  );
}
