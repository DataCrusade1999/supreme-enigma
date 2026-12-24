import { describe, expect, it } from "vitest";
import { projects } from "./projects";

describe("projects", () => {
  // The order and the words are the home page's, from the design spec.
  it("lists the four projects with the spec's summaries", () => {
    expect(projects.map(({ slug, summary }) => [slug, summary])).toEqual([
      [
        "this-website",
        "Three copies in three accounts. A change has to pass on two before it reaches this one.",
      ],
      [
        "riso-tape",
        "The design system behind this page. Every colour pair is checked and every release is signed.",
      ],
      [
        "private-network",
        "A VPN with its own encrypted DNS, and an alarm for when it stops answering.",
      ],
      ["bgm-looper", "Turns a music track into one that loops without a seam."],
    ]);
  });

  it("gives nothing away about where the private network is or who uses it", () => {
    const entry = JSON.stringify(projects.find(({ slug }) => slug === "private-network"));
    expect(entry).not.toMatch(/ashutosh-pandey\.com|\.dns\./i);
    expect(entry).not.toMatch(/\b\d{1,3}(\.\d{1,3}){3}\b/);
    expect(entry).not.toMatch(/\b[a-z]{2}-[a-z]+-\d\b|oracle|san jose|mumbai|virginia/i);
    // The source names the region and the hosting company.
    expect(entry).not.toMatch(/github\.com/i);
    expect(entry).not.toMatch(/\d+ (clients?|devices?|peers?|phones?|people|users?)/i);
  });
});
