import type { Metadata } from "next";
import NextLink from "next/link";
import { notFound } from "next/navigation";
import { Button, Link } from "@datacrusade1999/riso-tape/react";
import { BUILDINGS } from "../../../../components/home/Buildings";
import { Buoy } from "../../../../components/home/Ship";
import { PageBand, PageBands, PageTop } from "../../../../components/site/PageTop";
import { ProjectDemoGif } from "../../../../components/site/ProjectDemoGif";
import { projects } from "../../../../content/projects";

export async function generateStaticParams() {
  return projects.map((project) => ({ slug: project.slug }));
}

/** next/link for this site's pages, a plain anchor for everyone else's. */
function anchor({ label, href }: { label: string; href: string }) {
  return href.startsWith("/") ? <NextLink href={href}>{label}</NextLink> : <a href={href}>{label}</a>;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const project = projects.find((entry) => entry.slug === slug);
  return project ? { title: project.name, description: project.summary } : { title: "Page not found" };
}

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const project = projects.find((entry) => entry.slug === slug);
  if (!project) {
    notFound();
  }
  const [action, ...links] = project.links;
  const Building = BUILDINGS[project.slug];

  return (
    <PageBands>
      <PageTop
        title={project.name}
        back={{ href: "/projects", label: "All projects" }}
        drawing={Building ? <Building /> : null}
      >
        {project.about.map((paragraph) => (
          <p key={paragraph} className="page-lead">
            {paragraph}
          </p>
        ))}
        {action ? (
          <p className="page-actions">
            <Button asChild variant="primary">
              {anchor(action)}
            </Button>
            {links.map((link) => (
              <Link key={link.href} asChild>
                {anchor(link)}
              </Link>
            ))}
          </p>
        ) : null}
      </PageTop>

      {project.demoGif ? (
        <PageBand>
          <ProjectDemoGif
            src={project.demoGif}
            alt={`${project.name} demo`}
            width={1280}
            height={720}
            priority
          />
        </PageBand>
      ) : null}

      {project.steps ? (
        <PageBand kind="strong" title="How it works" titleId="how-it-works">
          <ol aria-labelledby="how-it-works" className="route">
            {project.steps.map((step) => (
              <li key={step.title}>
                <Buoy />
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </PageBand>
      ) : null}

      {project.facts ? (
        <PageBand kind="yellow" title="Details">
          <dl className="figures">
            {project.facts.map((fact) => (
              <div key={fact.label}>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        </PageBand>
      ) : null}

      <PageBand title="Built with">
        <ul className="labels">
          {project.builtWith.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </PageBand>
    </PageBands>
  );
}
