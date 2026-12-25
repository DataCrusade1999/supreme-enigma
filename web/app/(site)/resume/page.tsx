import type { Metadata } from "next";
import { Button } from "@datacrusade1999/riso-tape/react";
import { WorkAndSkills } from "../../../components/resume/WorkAndSkills";
import { Chart } from "../../../components/site/drawings";
import { PageBands, PageTop } from "../../../components/site/PageTop";
import { getPublishedResume } from "../../../lib/resume-content";

export const metadata: Metadata = {
  title: "Resume",
  description: "Where I have worked, newest first, and what I work with.",
};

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

      <WorkAndSkills resume={resume} />
    </PageBands>
  );
}
