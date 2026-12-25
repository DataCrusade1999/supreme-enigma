import type { MetadataRoute } from "next";
import { projects } from "../content/projects";
import { getReader } from "../lib/keystatic-reader";
import { SITE_URL } from "../lib/site/identity";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { blog, newsletter } = getReader().collections;
  const [posts, issues] = await Promise.all([blog.all(), newsletter.all()]);
  const written = (path: string, entries: typeof posts | typeof issues) =>
    entries.map(({ slug, entry: { date } }) => ({
      url: `${SITE_URL}${path}/${slug}`,
      ...(date ? { lastModified: date } : {}),
    }));

  const pages = ["/", "/about", "/projects", "/resume", "/contact", "/newsletter"];
  // The menu leaves an empty blog out too.
  if (posts.length > 0) pages.push("/blog");

  return [
    ...[...pages, ...projects.map(({ slug }) => `/projects/${slug}`)].map((path) => ({ url: SITE_URL + path })),
    ...written("/blog", posts),
    ...written("/newsletter", issues),
  ];
}
