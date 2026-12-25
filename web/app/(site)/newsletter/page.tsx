import type { Metadata } from "next";
import { getReader } from "../../../lib/keystatic-reader";
import { newestFirst } from "../../../lib/site/entries";
import { Bottle } from "../../../components/newsletter/Bottle";
import { SubscribeForm } from "../../../components/newsletter/SubscribeForm";
import { EntryList } from "../../../components/reading/EntryList";
import { PageBands, PageTop } from "../../../components/site/PageTop";

export const metadata: Metadata = {
  title: "Newsletter",
  description: "What I built, broke and fixed since the last issue.",
};

export default async function NewsletterPage() {
  const issues = newestFirst(await getReader().collections.newsletter.all());

  return (
    <PageBands>
      <PageTop title="Newsletter" afloat drawing={<Bottle />}>
        <p className="page-lead">
          {issues.length === 0
            ? "No issues yet. The first one goes to everyone on the list."
            : "What I built, broke and fixed since the last one."}
        </p>
        <SubscribeForm />
      </PageTop>
      <EntryList
        path="/newsletter"
        entries={issues.map(({ slug, entry: { title, date, summary } }) => ({ slug, title, date, summary }))}
      />
    </PageBands>
  );
}
