import { getReader } from "../../../lib/keystatic-reader";
import { BlogList } from "../../../components/blog/BlogList";
import { PageTitle } from "../../../components/site/PageTitle";

export default async function BlogPage() {
  const reader = getReader();
  const posts = await reader.collections.blog.all();
  const sorted = [...posts].sort((a, b) =>
    (b.entry.date ?? "").localeCompare(a.entry.date ?? ""),
  );

  return (
    <section>
      <PageTitle>Blog</PageTitle>
      {sorted.length === 0 ? (
        <p className="mt-10 text-xl">Nothing here yet.</p>
      ) : (
        <BlogList
          posts={sorted.map(({ slug, entry }) => ({
            slug,
            title: entry.title,
            date: entry.date ?? "",
            summary: entry.summary,
            tags: entry.tags,
          }))}
        />
      )}
    </section>
  );
}
