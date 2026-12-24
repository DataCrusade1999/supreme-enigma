import { Button } from "@datacrusade1999/riso-tape/react";
import { PageTitle } from "../../../components/site/PageTitle";
import { getPublishedResume } from "../../../lib/resume-content";

export default async function ResumePage() {
  const { resume, pdfPublished } = await getPublishedResume();

  return (
    <>
      <PageTitle>Resume</PageTitle>
      {/* Gated on the PDF, not on `published`: /resume.pdf answers on
       * current.pdf alone, and a half-finished publish can leave the JSON
       * present without it. */}
      {pdfPublished ? (
        <p className="mt-8">
          <Button asChild variant="primary">
            <a href="/resume.pdf" download>
              Download PDF
            </a>
          </Button>
        </p>
      ) : null}

      <ol aria-label="Work" className="mt-12 grid gap-10">
        {resume.work.map((entry) => (
          <li
            key={`${entry.org}-${entry.start}`}
            className="grid gap-x-12 gap-y-3 border-t-4 border-dotted border-current pt-5 md:grid-cols-12"
          >
            <div className="md:col-span-5">
              <h2 className="text-2xl font-extrabold leading-tight">{entry.role}</h2>
              <p className="mt-1 text-lg font-bold">{entry.org}</p>
              <p className="tabular-nums">
                {entry.start} to {entry.end}
              </p>
            </div>
            <ul className="grid max-w-[64ch] list-disc gap-2 pl-5 md:col-span-7">
              {entry.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>

      <h2 className="mt-16 text-3xl font-extrabold leading-tight">Skills</h2>
      <dl className="mt-5 grid gap-6 md:grid-cols-2">
        {resume.skills.map((group) => (
          <div key={group.group}>
            <dt className="text-lg font-bold">{group.group}</dt>
            <dd className="max-w-[60ch]">{group.items.join(", ")}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
