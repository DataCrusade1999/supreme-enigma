import NextLink from "next/link";
import { Link } from "@datacrusade1999/riso-tape/react";
import { projects } from "../../../content/projects";
import { PageTitle } from "../../../components/site/PageTitle";

export default function ProjectsPage() {
  return (
    <>
      <PageTitle>Projects</PageTitle>

      <ul aria-label="Projects" className="mt-10 grid gap-x-12 gap-y-10 md:grid-cols-2">
        {projects.map((project) => (
          <li key={project.slug}>
            <h2 className="text-[1.75rem] font-extrabold leading-tight">
              <Link asChild nav>
                <NextLink href={`/projects/${project.slug}`}>{project.name}</NextLink>
              </Link>
            </h2>
            <p className="mt-2 max-w-[46ch]">{project.summary}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
