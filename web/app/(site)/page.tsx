import type { Metadata } from "next";
import NextLink from "next/link";
import { Link, Title } from "@datacrusade1999/riso-tape/react";
import { BUILDINGS } from "../../components/home/Buildings";
import { HarbourStage } from "../../components/home/HarbourStage";
import { Buoy, Ship } from "../../components/home/Ship";
import { Bottle } from "../../components/newsletter/Bottle";
import { SubscribeForm } from "../../components/newsletter/SubscribeForm";
import { JsonLd } from "../../components/site/JsonLd";
import { projects } from "../../content/projects";
import { getReader } from "../../lib/keystatic-reader";
import { longDate } from "../../lib/site/entries";
import { PERSON, SITE_URL } from "../../lib/site/identity";
import { releaseLine } from "../../lib/site/latest-release";

// The release line is an hour old at most. When GitHub fails, the page says
// something plainer and asks again within the hour.
export const revalidate = 3600;

// Spelled out, since that refresh calls this page "/index" (#741) and the root
// layout's "./" would follow it.
export const metadata: Metadata = { alternates: { canonical: "/" } };

function BandTitle({ id, children }: { id: string; children: string }) {
  return (
    <Title as="h2" size="heading" plain id={id} className="site-title">
      {children}
    </Title>
  );
}

export default async function HomePage() {
  const [release, posts] = await Promise.all([releaseLine(), getReader().collections.blog.all()]);
  const newest = posts
    .filter(({ entry }) => entry.date)
    .sort((a, b) => b.entry.date!.localeCompare(a.entry.date!))
    .slice(0, 2);
  const steps = [
    { name: "dev", text: "Scanned, linted and tested." },
    { name: "stage", text: "Used by hand, then tested again on Windows and macOS." },
    { name: "main", text: release },
  ];
  const buildings = projects.map((project) => ({ project, Building: BUILDINGS[project.slug] }));

  return (
    <HarbourStage>
      <JsonLd data={{ "@type": "WebSite", name: PERSON.name, url: SITE_URL, author: PERSON }} />
      <div className="hero">
        <div className="hero-words">
          <svg aria-hidden="true" viewBox="0 0 2 2" className="sun">
            <circle cx="1" cy="1" r="1" fill="var(--draw-sun)" />
          </svg>
          <Title size="name" face="display" plain className="site-title home-name">
            Ashutosh Pandey
          </Title>
          <p data-words className="home-line">I build small tools, check every change and keep them running.</p>
        </div>
        <div aria-hidden="true" className="stage stage-harbour">
          <div className="drawing">
            {buildings.map(({ project, Building }) => (
              <Building key={project.slug} />
            ))}
          </div>
        </div>
        <canvas aria-hidden="true" data-view="harbour" />
      </div>

      <section aria-labelledby="run" className="band band-run">
        <BandTitle id="run">Things I run</BandTitle>
        <ul>
          {buildings.map(({ project, Building }, index) => (
            <li key={project.slug} data-look={index}>
              <div aria-hidden="true" className="plot">
                <Building />
              </div>
              <div className="sign">
                <h3>
                  <NextLink href={`/projects/${project.slug}`}>{project.name}</NextLink>
                </h3>
                <p>{project.summary}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <div aria-hidden="true" className="stage stage-voyage">
        <div className="drawing">
          <Buoy />
          <Buoy />
          <Buoy />
          <Ship />
        </div>
        <canvas data-view="voyage" />
      </div>
      <section aria-labelledby="ships" className="band band-ships">
        <BandTitle id="ships">How a change ships</BandTitle>
        <Ship />
        <ol>
          {steps.map(({ name, text }, index) => (
            <li key={name} data-sail={index}>
              <Buoy />
              <div>
                <h3>{name}</h3>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <div className={`band band-sheet ${newest.length > 0 ? "" : "shore"}`}>
        {newest.length > 0 ? (
          <section aria-labelledby="writing">
            <BandTitle id="writing">Writing</BandTitle>
            <ul>
              {newest.map(({ slug, entry }) => (
                <li key={slug}>
                  <h3>
                    <Link asChild nav>
                      <NextLink href={`/blog/${slug}`}>{entry.title}</NextLink>
                    </Link>
                  </h3>
                  <p>{longDate(entry.date!)}</p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <section aria-labelledby="by-email">
          <BandTitle id="by-email">New posts by email</BandTitle>
          <SubscribeForm variant="home" />
        </section>
        {newest.length > 0 ? null : (
          <div aria-hidden="true" className="page-drawing">
            <Bottle />
          </div>
        )}
      </div>
    </HarbourStage>
  );
}
