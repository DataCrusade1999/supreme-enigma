import type { Metadata } from "next";
import { Chip } from "@datacrusade1999/riso-tape/react";
import { getReader } from "../../../lib/keystatic-reader";
import { isButtondownConfigured, listEmailSlugs } from "../../../lib/buttondown";
import { SendButton } from "../../../components/newsletter/SendButton";
import { Band } from "../../../components/tools/Band";
import { ToolBanner } from "../../../components/tools/ToolBanner";
import { ToolFrame } from "../../../components/tools/ToolFrame";
import { toolMetadata } from "../../../lib/tool-metadata";

export const metadata: Metadata = toolMetadata("newsletter-admin");

export const dynamic = "force-dynamic";

export default async function NewsletterAdminPage() {
  const reader = getReader();
  const issues = await reader.collections.newsletter.all();
  const sorted = [...issues].sort((a, b) =>
    (b.entry.date ?? "").localeCompare(a.entry.date ?? ""),
  );

  // Asked once, before the list is read. On an unset key the call would throw,
  // and the catch below would render every issue as "Buttondown unreachable",
  // which hides a broken integration behind what looks like an outage.
  const configured = isButtondownConfigured();

  // One walk of Buttondown's list for every issue, not one per issue (#132):
  // the per-issue fan-out sent issues × pages requests at once, and one 429
  // left that issue without a Send button.
  let sentSlugs: Set<string> | null = null;
  let problem: string | null = null;
  if (!configured) {
    problem = "BUTTONDOWN_API_KEY is not set";
  } else {
    try {
      sentSlugs = await listEmailSlugs();
    } catch {
      // A configured key that still failed is a different problem —
      // Buttondown down, key revoked, network. Says so rather than
      // blaming configuration.
      problem = "Buttondown unreachable";
    }
  }

  const withStatus = sorted.map(({ slug, entry }) => ({
    slug,
    title: entry.title,
    date: entry.date ?? "",
    sent: sentSlugs === null ? null : sentSlugs.has(slug),
    problem,
  }));

  return (
    <ToolFrame tool="newsletter-admin">
      <ToolBanner tool="newsletter-admin" title="Send an issue" lead="Every archived issue, newest first.">
        <p className="font-bold">
          Sending emails every current Buttondown subscriber and cannot be undone.
        </p>
      </ToolBanner>

      <Band>
        {withStatus.length === 0 ? (
          <p>No issues yet.</p>
        ) : (
          <ul className="tool-list max-w-[920px]">
            {withStatus.map((issue) => (
              <li key={issue.slug} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <div className="flex-1 basis-40">
                  <p className="tabular-nums">{issue.date}</p>
                  <h2 className="tool-heading">{issue.title}</h2>
                </div>
                {issue.sent === true && <Chip tone="outline">Sent</Chip>}
                {issue.sent === false && <SendButton slug={issue.slug} />}
                {issue.problem !== null && <p className="tool-error">{issue.problem}</p>}
              </li>
            ))}
          </ul>
        )}
      </Band>
    </ToolFrame>
  );
}
