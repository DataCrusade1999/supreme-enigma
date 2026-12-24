import { Button } from "@datacrusade1999/riso-tape/react";
import { Buoy } from "../../../components/home/Ship";
import { Chart } from "../../../components/site/drawings";
import { PageBand, PageBands, PageTop } from "../../../components/site/PageTop";
import { getPublishedResume } from "../../../lib/resume-content";

export default async function ResumePage() {
  const { resume, pdfPublished } = await getPublishedResume();

  return (
    <PageBands>
      <PageTop title="Resume" drawing={<Chart />}>
        <p className="page-lead">Where I have worked, newest first.</p>
        {/* Gated on the PDF, not on `published`: /resume.pdf answers on
         * current.pdf alone, and a half-finished publish can leave the JSON
         * present without it. */}
        {pdfPublished ? (
          <p>
            <Button asChild variant="primary">
              <a href="/resume.pdf" download>
                Download PDF
              </a>
            </Button>
          </p>
        ) : null}
      </PageTop>

      <PageBand kind="sheet">
        <ol aria-label="Work" className="jobs">
          {resume.work.map((entry) => (
            <li key={`${entry.org}-${entry.start}`}>
              <Buoy />
              <div>
                <h2>{entry.role}</h2>
                <p className="job-org">{entry.org}</p>
                <p className="job-dates">
                  {entry.start} to {entry.end}
                </p>
              </div>
              <ul>
                {entry.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </PageBand>

      <PageBand kind="yellow" title="Skills">
        <dl className="skills">
          {resume.skills.map((group) => (
            <div key={group.group}>
              <dt>{group.group}</dt>
              <dd>{group.items.join(", ")}</dd>
            </div>
          ))}
        </dl>
      </PageBand>
    </PageBands>
  );
}
