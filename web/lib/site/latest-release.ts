import { z } from "zod";

const LATEST = "https://api.github.com/repos/DataCrusade1999/supreme-enigma/releases/latest";

const Release = z.object({
  tag_name: z.string().regex(/^v\d+\.\d+\.\d+$/),
  published_at: z.iso.datetime(),
});

const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

/** What is in production now. The release is tagged after the site is built, so
 * this asks GitHub, and says something true without a version if it can't. */
export async function releaseLine(): Promise<string> {
  try {
    const res = await fetch(LATEST, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const { tag_name, published_at } = Release.parse(await res.json());
    return `${tag_name}, out since ${date.format(new Date(published_at))}.`;
  } catch {
    return "What you are looking at.";
  }
}
