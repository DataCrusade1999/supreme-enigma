import type { Metadata } from "next";
import type { CSSProperties } from "react";
import NextLink from "next/link";
import { Link, ToolCard } from "@datacrusade1999/riso-tape/react";
import { PageTitle } from "../../components/site/PageTitle";
import { artStyle } from "../../components/tools/art";
import { Band, Section } from "../../components/tools/Band";
import { ToolFrame } from "../../components/tools/ToolFrame";
import { ToolScene } from "../../components/tools/ToolScene";
import type { ObjectId } from "../../components/tools/scene/objects";
import { ToolIcon } from "../../components/tools/ToolIcon";
import { ACCESS_EMAIL, requestAccessHref } from "../../lib/authz/access-request";
import { describeGrant, myGrants } from "../../lib/authz/my-grants";
import { visibleTools } from "../../lib/authz/visible-tools";

export const metadata: Metadata = { title: "Tools" };

// The outcome /api/auth/callback passes on after Cognito's passkey page.
const PASSKEY_MESSAGES: Record<string, string> = {
  added: "Passkey added. Use it the next time you sign in.",
  failed: "The passkey was not added.",
};

export default async function ToolsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { passkey } = await searchParams;
  const passkeyMessage = typeof passkey === "string" ? PASSKEY_MESSAGES[passkey] : undefined;
  const tools = await visibleTools();
  const grants = await myGrants();

  return (
    <ToolFrame hub>
      <div className="px-(--site-gutter) pt-5 pb-6 text-lg">
        <PageTitle>Tools</PageTitle>
        <p className="mt-5">The tools this account can open.</p>
        {passkeyMessage ? (
          <p role="status" className="mt-4 font-bold">
            {passkeyMessage}
          </p>
        ) : null}
        {tools.length === 0 ? (
          <p className="mt-4 max-w-[52ch]">
            Nothing is open to this account yet. Write to{" "}
            <Link inline href={requestAccessHref("Access request")}>
              {ACCESS_EMAIL}
            </Link>{" "}
            to ask.
          </p>
        ) : null}
      </div>

      {tools.length > 0 ? (
        <>
          <div
            aria-hidden="true"
            className="tool-row"
            style={{ "--tools": tools.length } as CSSProperties}
          >
            {tools.map((tool, i) => (
              <span key={tool.id} className="tool-still" style={artStyle(tool.id)} data-look={i} />
            ))}
            <ToolScene view={{ tools: tools.map((tool) => tool.id as ObjectId) }} />
          </div>
          <div className="band tool-band tool-main tool-shelf" data-theme="light">
            <ul className="tool-cards">
              {tools.map((tool, i) => (
                <li key={tool.href} data-look={i}>
                  <ToolCard
                    title={tool.name}
                    description={tool.blurb}
                    href={tool.href}
                    linkComponent={NextLink}
                    header={<ToolIcon tool={tool.id} kind={tool.kind} />}
                  />
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : null}

      {grants.length > 0 ? (
        <Band kind="strong">
          <Section label="Your grants">
            <ul className="tool-list">
              {grants.map((grant) => (
                <li key={grant.action}>{describeGrant(grant)}</li>
              ))}
            </ul>
          </Section>
        </Band>
      ) : null}

      <div className="flex flex-wrap gap-x-10 gap-y-2 px-(--site-gutter) py-6 text-lg">
        <p>
          {/* Through sign-in first: Cognito only adds a passkey for a user with
           * a live managed-login session, which outlasts ours by far less. The
           * owner entry, because /passkeys/add needs the native user's session,
           * not a Google one. */}
          <Link inline href="/api/auth/login?as=owner&next=%2Fapi%2Fauth%2Fpasskey">
            Add a passkey
          </Link>{" "}
          for this device.
        </p>
        <p>
          Back to the{" "}
          <Link inline asChild>
            <NextLink href="/">public site</NextLink>
          </Link>
          .
        </p>
      </div>
    </ToolFrame>
  );
}
