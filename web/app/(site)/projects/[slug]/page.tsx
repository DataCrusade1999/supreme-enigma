import NextLink from "next/link";
import { notFound } from "next/navigation";
import { Button, Link } from "@datacrusade1999/riso-tape/react";
import { projects } from "../../../../content/projects";
import { PageTitle } from "../../../../components/site/PageTitle";
import { ProjectDemoGif } from "../../../../components/site/ProjectDemoGif";

const SECTION_HEADING = "text-2xl font-extrabold leading-tight";

export async function generateStaticParams() {
  return projects.map((project) => ({ slug: project.slug }));
}

/** next/link for this site's pages, a plain anchor for everyone else's. */
function anchor({ label, href }: { label: string; href: string }) {
  return href.startsWith("/") ? <NextLink href={href}>{label}</NextLink> : <a href={href}>{label}</a>;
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

  return (
    <article>
      <Link asChild nav>
        <NextLink href="/projects">All projects</NextLink>
      </Link>

      <div className="mt-4">
        <PageTitle>{project.name}</PageTitle>
      </div>

      <div className="mt-8 grid gap-x-16 gap-y-12 md:grid-cols-12">
        <div className="md:col-span-7">
          {project.about.map((paragraph) => (
            <p key={paragraph} className="mb-4 max-w-[60ch] text-lg">
              {paragraph}
            </p>
          ))}

          {action ? (
            <p className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4">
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

          {project.demoGif ? (
            <div className="mt-12">
              <ProjectDemoGif
                src={project.demoGif}
                alt={`${project.name} demo`}
                width={1280}
                height={720}
                priority
              />
            </div>
          ) : null}

          {project.steps ? (
            <section className="mt-14">
              <h2 id="how-it-works" className={SECTION_HEADING}>
                How it works
              </h2>
              <ol aria-labelledby="how-it-works" className="mt-5 grid gap-6">
                {project.steps.map((step) => (
                  <li key={step.title} className="border-t-4 border-dotted border-current pt-4">
                    <h3 className="text-xl font-extrabold">{step.title}</h3>
                    <p className="mt-1 max-w-[60ch]">{step.detail}</p>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </div>

        <div className="md:col-span-4 md:col-start-9">
          <h2 className={SECTION_HEADING}>Built with</h2>
          <ul className="mt-3 grid gap-1">
            {project.builtWith.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>

          {project.facts ? (
            <>
              <h2 className={`mt-10 ${SECTION_HEADING}`}>Details</h2>
              <dl className="mt-3 grid gap-3">
                {project.facts.map((fact) => (
                  <div key={fact.label}>
                    <dt className="font-bold">{fact.label}</dt>
                    <dd className="tabular-nums">{fact.value}</dd>
                  </div>
                ))}
              </dl>
            </>
          ) : null}
        </div>
      </div>
    </article>
  );
}
