import type { Metadata } from "next";
import NextLink from "next/link";
import { BUILDINGS } from "../../../components/home/Buildings";
import { Crane } from "../../../components/site/drawings";
import { PageBand, PageBands, PageTop } from "../../../components/site/PageTop";
import { projects } from "../../../content/projects";

export const metadata: Metadata = {
  title: "Projects",
  description: "Four things I built and keep running.",
};

export default function ProjectsPage() {
  return (
    <PageBands>
      <PageTop title="Projects" drawing={<Crane />}>
        <p className="page-lead">Four things I built and keep running.</p>
      </PageTop>
      <PageBand kind="sheet">
        <ul aria-label="Projects" className="project-cards">
          {projects.map((project) => {
            const Building = BUILDINGS[project.slug];
            return (
              <li key={project.slug}>
                <div aria-hidden="true" className="project-plot">
                  <Building />
                </div>
                <div className="project-words">
                  <h2>
                    <NextLink href={`/projects/${project.slug}`}>{project.name}</NextLink>
                  </h2>
                  <p>{project.summary}</p>
                  <p className="project-with">{project.builtWith.slice(0, 4).join(", ")}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </PageBand>
    </PageBands>
  );
}
