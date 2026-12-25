import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getReader } from "../../../../lib/keystatic-reader";
import { neighbours } from "../../../../lib/site/entries";
import { EntryPage } from "../../../../components/reading/EntryPage";
import { Markdown } from "../../../../components/reading/Markdown";

export async function generateStaticParams() {
  const slugs = await getReader().collections.blog.list();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const entry = await getReader().collections.blog.read((await params).slug);
  if (!entry) return { title: "Page not found" };
  return { title: entry.title, description: entry.summary || undefined };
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
