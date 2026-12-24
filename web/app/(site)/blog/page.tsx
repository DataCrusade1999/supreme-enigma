import { getReader } from "../../../lib/keystatic-reader";
import { BlogList } from "../../../components/blog/BlogList";
import { NoticeBoard } from "../../../components/site/drawings";
import { PageBand, PageBands, PageTop } from "../../../components/site/PageTop";

export default async function BlogPage() {
  const reader = getReader();
  const posts = await reader.collections.blog.all();
  const sorted = [...posts].sort((a, b) =>
    (b.entry.date ?? "").localeCompare(a.entry.date ?? ""),
  );

  return (
    <PageBands>
      <PageTop title="Blog" drawing={<NoticeBoard />}>
        {sorted.length === 0 ? <p className="page-lead">Nothing here yet.</p> : null}
      </PageTop>
      {sorted.length > 0 ? (
        <PageBand>
          <BlogList
            posts={sorted.map(({ slug, entry }) => ({
              slug,
              title: entry.title,
              date: entry.date ?? "",
              summary: entry.summary,
              tags: entry.tags,
            }))}
          />
        </PageBand>
      ) : null}
    </PageBands>
  );
}
