import type { Metadata } from "next";
import NextLink from "next/link";
import { Button, Link } from "@datacrusade1999/riso-tape/react";
import { Ship } from "../../../components/home/Ship";
import { Gauge, Hammer, Lens } from "../../../components/site/drawings";
import { PageBand, PageBands, PageTop } from "../../../components/site/PageTop";
import { getPublishedResume } from "../../../lib/resume-content";

export const metadata: Metadata = {
  title: "About",
  description: "What I do: build small tools, check every change and keep them running.",
};

export default async function AboutPage() {
  const { resume, published } = await getPublishedResume();

  return (
    <PageBands>
      <PageTop title="About" afloat drawing={<Ship />}>
        <p className="page-say">I build small tools, check every change and keep them running.</p>
      </PageTop>

      <div className="about-work">
        <PageBand kind="yellow">
          <Hammer />
          <h2>Build</h2>
          <p>This site, the design system it is printed with, a private network and a tool for looping music.</p>
        </PageBand>
        <PageBand>
          <Lens />
          <h2>Check</h2>
          <p>A change is tested on dev, then used by hand and tested again on stage, before it reaches main.</p>
        </PageBand>
        <PageBand kind="strong">
          <Gauge />
          <h2>Run</h2>
          <p>Alarms for what must not stop, and a written way back for when it does.</p>
        </PageBand>
      </div>

      <PageBand kind="sheet" className="about-end">
        <div className="about-line">
          {/* The placeholder resume is bracketed copy, so it waits for a real one. */}
          {published ? (
            <>
              <h2>{resume.headline.title}</h2>
              <p>{resume.headline.summary}</p>
            </>
          ) : null}
          <p className="page-actions">
            <Button asChild variant="primary">
              <NextLink href="/projects">See the projects</NextLink>
            </Button>
            <Link asChild>
              <NextLink href="/resume">Read the resume</NextLink>
            </Link>
          </p>
        </div>
      </PageBand>
    </PageBands>
  );
}
