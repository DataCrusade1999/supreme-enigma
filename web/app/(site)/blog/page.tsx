import type { Metadata } from "next";
import { getReader } from "../../../lib/keystatic-reader";
import { newestFirst } from "../../../lib/site/entries";
import { EntryList } from "../../../components/reading/EntryList";
import { NoticeBoard } from "../../../components/site/drawings";
import { PageBands, PageTop } from "../../../components/site/PageTop";

export const metadata: Metadata = {
  title: "Blog",
  description: "Notes on testing, releases and keeping things running.",
};

export default async function BlogPage() {
  const posts = newestFirst(await getReader().collections.blog.all());

  return (
    <PageBands>
      <PageTop title="Blog" drawing={<NoticeBoard />}>
        <p className="page-lead">
          {posts.length === 0 ? "Nothing here yet." : "Notes on testing, releases and keeping things running."}
        </p>
      </PageTop>
      <EntryList
        path="/blog"
        entries={posts.map(({ slug, entry: { title, date, summary, tags } }) => ({ slug, title, date, summary, tags }))}
      />
    </PageBands>
  );
}
