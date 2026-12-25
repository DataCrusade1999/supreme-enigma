import type { Metadata } from "next";
import { getObjectBytes } from "../../../../../lib/aws";
import { draftJsonKey, resumeBucket } from "../../../../../lib/resume-keys";
import { resumeSchema } from "../../../../../lib/resume-schema";
import { WorkAndSkills } from "../../../../../components/resume/WorkAndSkills";
import { PageBand, PageBands } from "../../../../../components/site/PageTop";
import { Band } from "../../../../../components/tools/Band";
import { ToolBanner } from "../../../../../components/tools/ToolBanner";
import { ToolFrame } from "../../../../../components/tools/ToolFrame";

// "absolute", since the resume admin's own title clears the site's template here.
export const metadata: Metadata = { title: { absolute: "Resume preview · Ashutosh Pandey" } };

// Always fresh: a draft changes on every save, and a cached preview showing
// the previous correction is worse than no preview.
export const dynamic = "force-dynamic";

export default async function DraftPreviewPage({
  params,
}: {
  params: Promise<{ draftId: string }>;
}) {
  const { draftId } = await params;

  let content;
  try {
    const bytes = await getObjectBytes(resumeBucket(), draftJsonKey(draftId));
    content = resumeSchema.parse(JSON.parse(bytes.toString("utf8")));
  } catch {
    return (
      <ToolFrame tool="resume-admin">
        <ToolBanner tool="resume-admin" title="Resume preview" />
        <Band>
          <p className="tool-error">No readable draft for that id. Extract one first.</p>
        </Band>
      </ToolFrame>
    );
  }

  return (
    <ToolFrame tool="resume-admin">
      <ToolBanner
        tool="resume-admin"
        title="Resume preview"
        lead="Not published. The first part goes on the About page, the rest on the resume page."
      />
      <PageBands>
        <PageBand title={content.headline.name}>
          <p className="mt-2 text-xl font-bold">{content.headline.title}</p>
          <p className="mt-4 max-w-[60ch]">{content.headline.summary}</p>
        </PageBand>
        <WorkAndSkills resume={content} />
      </PageBands>
    </ToolFrame>
  );
}
