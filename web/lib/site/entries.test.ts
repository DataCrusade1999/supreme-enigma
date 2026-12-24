import { describe, expect, it } from "vitest";
import { longDate, neighbours, newestFirst } from "./entries";

const entry = (slug: string, date: string | null) => ({ slug, entry: { title: slug, date } });
const entries = [entry("old", "2026-01-01"), entry("undated", null), entry("new", "2026-03-01"), entry("middle", "2026-02-01")];

it("writes a date out", () => {
  expect(longDate("2026-12-24")).toBe("24 December 2026");
});

it("puts the newest first and an undated entry last", () => {
  expect(newestFirst(entries).map(({ slug }) => slug)).toEqual(["new", "middle", "old", "undated"]);
});

describe("neighbours", () => {
  it.each([
    ["new", undefined, "middle"],
    ["middle", "new", "old"],
    ["undated", "old", undefined],
    ["missing", undefined, undefined],
  ])("of %s", (slug, newer, older) => {
    const found = neighbours(entries, slug);
    expect(found.newer?.slug).toBe(newer);
    expect(found.older?.slug).toBe(older);
  });
});
