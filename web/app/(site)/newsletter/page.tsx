import { getReader } from "../../../lib/keystatic-reader";
import { IssueList } from "../../../components/newsletter/IssueList";
import { SubscribeForm } from "../../../components/newsletter/SubscribeForm";
import { PageTitle } from "../../../components/site/PageTitle";

export default async function NewsletterPage() {
  const reader = getReader();
  const issues = await reader.collections.newsletter.all();
  const sorted = [...issues].sort((a, b) =>
    (b.entry.date ?? "").localeCompare(a.entry.date ?? ""),
  );

  return (
    <section>
      <PageTitle>Newsletter</PageTitle>
      <IssueList
        issues={sorted.map(({ slug, entry }) => ({
          slug,
          title: entry.title,
          date: entry.date ?? "",
          summary: entry.summary,
        }))}
      />
      <SubscribeForm />
    </section>
  );
}
