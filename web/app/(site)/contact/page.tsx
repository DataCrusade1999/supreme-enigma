import type { Metadata } from "next";
import { Link } from "@datacrusade1999/riso-tape/react";
import { LetterBox } from "../../../components/site/drawings";
import { PageBand, PageBands, PageTop } from "../../../components/site/PageTop";

const CHANNELS = [
  {
    label: "Email",
    href: "mailto:ashutosh.pandeyhlr007@gmail.com",
    text: "ashutosh.pandeyhlr007@gmail.com",
    kind: "yellow",
  },
  {
    label: "GitHub",
    href: "https://github.com/DataCrusade1999",
    text: "github.com/DataCrusade1999",
    kind: "sheet",
  },
] as const;

export const metadata: Metadata = {
  title: "Contact",
  description: "Email is the fastest way to reach me.",
};

export default function ContactPage() {
  return (
    <PageBands>
      <PageTop title="Contact" drawing={<LetterBox />}>
        <p className="page-lead">Email is the fastest way to reach me.</p>
      </PageTop>
      <div className="channels">
        {CHANNELS.map(({ label, href, text, kind }) => (
          <PageBand key={label} kind={kind} title={label}>
            <Link href={href} nav>
              {text}
            </Link>
          </PageBand>
        ))}
      </div>
    </PageBands>
  );
}
