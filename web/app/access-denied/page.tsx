import NextLink from "next/link";
import { Link } from "@datacrusade1999/riso-tape/react";
import { Door, Gate } from "../../components/tools/Door";
import { ACCESS_EMAIL, requestAccessHref } from "../../lib/authz/access-request";
import { TOOLS } from "../../lib/route-gate";

const MESSAGES: Record<string, string> = {
  forbidden: "This account can't open that.",
  no_grant: "That uses paid services, and needs a separate grant.",
  quota_exhausted: "You've used every run your grant allowed.",
  no_tool_grant: "You don't have access to that tool yet.",
  grant_expired: "Your grant for that has expired.",
  authorization_unavailable: "Access can't be checked right now.",
};

const TOOL_NAMES: Record<string, string> = { hub: "Tools hub", ...Object.fromEntries(TOOLS.map((t) => [t.id, t.name])) };
// Only the action shapes the gate produces; anything else is dropped from the subject.
const ACTION = /^[a-z]+(:[a-z]+)?$/;

export default async function AccessDeniedPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { reason, tool, action } = await searchParams;
  const message = (typeof reason === "string" && MESSAGES[reason]) || MESSAGES.forbidden;
  const toolName = typeof tool === "string" ? TOOL_NAMES[tool] : undefined;
  const actionId = typeof action === "string" && ACTION.test(action) ? action : undefined;
  const subject = ["Access request:", toolName, actionId].filter(Boolean).join(" ");

  return (
    <Gate title="Not available">
      <p className="text-[1.375rem] font-bold">{message}</p>
      {reason !== "authorization_unavailable" ? (
        <p>
          To ask for it, write to{" "}
          <Link inline href={requestAccessHref(subject)}>
            {ACCESS_EMAIL}
          </Link>
          .
        </p>
      ) : null}
      <p>
        Back to{" "}
        <Link inline asChild>
          <NextLink href="/tools">your tools</NextLink>
        </Link>
        .
      </p>
      <Door state="locked" />
    </Gate>
  );
}
