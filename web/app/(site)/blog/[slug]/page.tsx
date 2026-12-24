import { notFound } from "next/navigation";
import { getReader } from "../../../../lib/keystatic-reader";
import { neighbours } from "../../../../lib/site/entries";
import { EntryPage } from "../../../../components/reading/EntryPage";
import { Markdown } from "../../../../components/reading/Markdown";

export async function generateStaticParams() {
  const slugs = await getReader().collections.blog.list();
  return slugs.map((slug) => ({ slug }));
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { blog } = getReader().collections;
  const entry = await blog.read(slug);
  if (!entry) notFound();

  return (
    <EntryPage
      kind="post"
      title={entry.title}
      date={entry.date}
      tags={entry.tags}
      {...neighbours(await blog.all(), slug)}
    >
      <Markdown source={await entry.content()} />
    </EntryPage>
  );
}
