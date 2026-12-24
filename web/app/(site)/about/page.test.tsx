import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/resume-content", () => ({ getPublishedResume: vi.fn() }));

import AboutPage from "./page";
import { placeholderResume } from "@/content/resume";
import { getPublishedResume } from "@/lib/resume-content";

const RESUME = {
  headline: {
    name: "Real Name",
    title: "QA Engineer & DevOps Operator",
    summary: "Builds reliable systems and removes manual toil.",
  },
  work: [{ role: "R", org: "O", start: "2025", end: "Present", bullets: ["b"] }],
  skills: [{ group: "Languages", items: ["TypeScript"] }],
};

describe("AboutPage", () => {
  it("renders the published title and summary", async () => {
    vi.mocked(getPublishedResume).mockResolvedValue({ resume: RESUME, published: true, pdfPublished: true });

    render(await AboutPage());

    expect(screen.getByText("QA Engineer & DevOps Operator")).toBeInTheDocument();
    expect(
      screen.getByText("Builds reliable systems and removes manual toil."),
    ).toBeInTheDocument();
  });

  it("still renders before the first publish", async () => {
    // The page must not error or go blank when nothing is published — it is
    // the live state of production until the first publish.
    vi.mocked(getPublishedResume).mockResolvedValue({
      resume: RESUME,
      published: false,
      pdfPublished: false,
    });

    render(await AboutPage());

    expect(screen.getByRole("heading", { level: 1, name: "About" })).toBeInTheDocument();
    expect(screen.queryByText("QA Engineer & DevOps Operator")).not.toBeInTheDocument();
  });

  it("links to the projects and the resume, published or not", async () => {
    vi.mocked(getPublishedResume).mockResolvedValue({
      resume: RESUME,
      published: false,
      pdfPublished: false,
    });

    render(await AboutPage());

    expect(screen.getByRole("link", { name: "See the projects" })).toHaveAttribute("href", "/projects");
    expect(screen.getByRole("link", { name: "Read the resume" })).toHaveAttribute("href", "/resume");
  });

  it("has no bracketed placeholder", async () => {
    vi.mocked(getPublishedResume).mockResolvedValue({
      resume: placeholderResume,
      published: false,
      pdfPublished: false,
    });

    const { container } = render(await AboutPage());

    expect(container.textContent).not.toMatch(/\[/);
  });
});
