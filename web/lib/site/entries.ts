const LONG = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

/** "24 December 2026" for "2026-12-24". */
export function longDate(date: string): string {
  return LONG.format(new Date(date));
}

type Dated = { slug: string; entry: { title: string; date: string | null } };

/** Posts or issues, newest first; the ones without a date come last. */
export function newestFirst<T extends Dated>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => (b.entry.date ?? "").localeCompare(a.entry.date ?? ""));
}

export type Neighbour = { slug: string; title: string; date: string | null };

/** What was written just after and just before `slug`, in the order of the list page. */
export function neighbours(
  entries: readonly Dated[],
  slug: string,
): { newer: Neighbour | null; older: Neighbour | null } {
  const sorted = newestFirst(entries);
  const index = sorted.findIndex((candidate) => candidate.slug === slug);
  const at = (position: number) => {
    const found = index < 0 ? undefined : sorted[position];
    return found ? { slug: found.slug, title: found.entry.title, date: found.entry.date } : null;
  };
  return { newer: at(index - 1), older: at(index + 1) };
}
