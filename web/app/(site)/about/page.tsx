import NextLink from "next/link";
import { Button, Link } from "@datacrusade1999/riso-tape/react";
import { PageTitle } from "../../../components/site/PageTitle";
import { getPublishedResume } from "../../../lib/resume-content";

export default async function AboutPage() {
  const { resume, published } = await getPublishedResume();

  return (
    <>
      <PageTitle>About</PageTitle>
      <p className="mt-8 max-w-[24ch] text-[clamp(1.75rem,4vw,3rem)] font-extrabold leading-[1.1]">
        I build small tools, check every change and keep them running.
      </p>

      {/* The placeholder resume is bracketed copy, so it waits for a real one. */}
      {published ? (
        <div className="mt-8 max-w-[60ch] text-lg">
          <p className="font-bold">{resume.headline.title}</p>
          <p className="mt-2">{resume.headline.summary}</p>
        </div>
      ) : null}

      <p className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
        <Button asChild variant="primary">
          <NextLink href="/projects">See the projects</NextLink>
        </Button>
        <Link asChild>
          <NextLink href="/resume">Read the resume</NextLink>
        </Link>
      </p>
    </>
  );
}
