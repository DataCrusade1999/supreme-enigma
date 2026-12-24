import { Buoy } from "../home/Ship";
import { PageBand } from "../site/PageTop";
import type { Resume } from "../../lib/resume-schema";

/** The resume below its title, on the public page and in the admin's preview. */
export function WorkAndSkills({ resume }: { resume: Pick<Resume, "work" | "skills"> }) {
  return (
    <>
      <PageBand kind="sheet">
        <ol aria-label="Work" className="jobs">
          {resume.work.map((entry) => (
            <li key={`${entry.org}-${entry.start}`}>
              <Buoy />
              <div>
                <h2>{entry.role}</h2>
                <p className="job-org">{entry.org}</p>
                <p className="job-dates">
                  {entry.start} to {entry.end}
                </p>
              </div>
              <ul>
                {entry.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </PageBand>

      <PageBand kind="yellow" title="Skills">
        <dl className="skills">
          {resume.skills.map((group) => (
            <div key={group.group}>
              <dt>{group.group}</dt>
              <dd>{group.items.join(", ")}</dd>
            </div>
          ))}
        </dl>
      </PageBand>
    </>
  );
}
