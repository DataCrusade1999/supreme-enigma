import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { projects } from "../../../content/projects";
import ProjectsPage from "./page";

describe("ProjectsPage", () => {
  it("links every project to its page, with its summary", () => {
    render(<ProjectsPage />);
    const rows = within(screen.getByRole("list", { name: "Projects" })).getAllByRole("listitem");
    expect(rows).toHaveLength(projects.length);
    projects.forEach((project, index) => {
      expect(within(rows[index]).getByRole("link", { name: project.name })).toHaveAttribute(
        "href",
        `/projects/${project.slug}`,
      );
      expect(rows[index]).toHaveTextContent(project.summary);
    });
  });

  it("says how many there are", () => {
    render(<ProjectsPage />);
    expect(screen.getByText("Four things I built and keep running.")).toBeInTheDocument();
    expect(projects).toHaveLength(4);
  });

  it("does not number a list that has no order", () => {
    render(<ProjectsPage />);
    expect(screen.queryByText("01")).not.toBeInTheDocument();
  });
});
