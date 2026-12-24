import { getReader } from "../../../lib/keystatic-reader";
import { Bottle } from "../../../components/newsletter/Bottle";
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
      <div className="flex flex-wrap gap-x-16">
        <div className="min-w-0 flex-[1_1_20rem]">
          {sorted.length === 0 ? (
            <p className="mt-10 text-xl">No issues yet.</p>
          ) : (
            <IssueList
              issues={sorted.map(({ slug, entry }) => ({
                slug,
                title: entry.title,
                date: entry.date ?? "",
                summary: entry.summary,
              }))}
            />
          )}
          <SubscribeForm />
        </div>
        <Bottle />
      </div>
    </section>
  );
}
