import { getReader } from "../../../lib/keystatic-reader";
import { Bottle } from "../../../components/newsletter/Bottle";
import { IssueList } from "../../../components/newsletter/IssueList";
import { SubscribeForm } from "../../../components/newsletter/SubscribeForm";
import { PageBand, PageBands, PageTop } from "../../../components/site/PageTop";

export default async function NewsletterPage() {
  const reader = getReader();
  const issues = await reader.collections.newsletter.all();
  const sorted = [...issues].sort((a, b) =>
    (b.entry.date ?? "").localeCompare(a.entry.date ?? ""),
  );

  return (
    <PageBands>
      <PageTop title="Newsletter" afloat drawing={<Bottle />}>
        {sorted.length === 0 ? (
          <p className="page-lead">No issues yet. The first one goes to everyone on the list.</p>
        ) : null}
        <SubscribeForm />
      </PageTop>
      {sorted.length > 0 ? (
        <PageBand>
          <IssueList
            issues={sorted.map(({ slug, entry }) => ({
              slug,
              title: entry.title,
              date: entry.date ?? "",
              summary: entry.summary,
            }))}
          />
        </PageBand>
      ) : null}
    </PageBands>
  );
}
