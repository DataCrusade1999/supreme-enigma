import { Link } from "@datacrusade1999/riso-tape/react";
import { PageTitle } from "../../../components/site/PageTitle";

const CHANNELS = [
  {
    label: "Email",
    href: "mailto:ashutosh.pandeyhlr007@gmail.com",
    text: "ashutosh.pandeyhlr007@gmail.com",
  },
  {
    label: "GitHub",
    href: "https://github.com/DataCrusade1999",
    text: "github.com/DataCrusade1999",
  },
];

export default function ContactPage() {
  return (
    <>
      <PageTitle>Contact</PageTitle>
      <p className="mt-8 text-lg">Email is the fastest way to reach me.</p>

      <dl className="mt-10 grid gap-8">
        {CHANNELS.map(({ label, href, text }) => (
          <div key={label}>
            <dt className="font-bold">{label}</dt>
            <dd className="text-[clamp(1.25rem,3vw,2rem)] font-extrabold leading-tight">
              <Link href={href} nav className="[overflow-wrap:anywhere]">
                {text}
              </Link>
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}
