import type { Metadata } from "next";
import NextLink from "next/link";
import { Link } from "@datacrusade1999/riso-tape/react";
import { Door, Gate } from "../../components/tools/Door";
import { ACCESS_EMAIL, requestAccessHref } from "../../lib/authz/access-request";

export const metadata: Metadata = { title: "Access requested" };

// Outside the (site) group like /login: the visitor is signed in but has been
// given nothing yet, so there is no nav into the tools.
export default function AccessRequestedPage() {
  return (
    <Gate title="Access requested">
      <p className="max-w-[52ch]">
        You&apos;re signed in, but this account hasn&apos;t been given access yet. Write to{" "}
        <Link inline href={requestAccessHref("Access request")}>
          {ACCESS_EMAIL}
        </Link>{" "}
        with who you are and what you&apos;d like to try.
      </p>
      <p>
        Back to the{" "}
        <Link inline asChild>
          <NextLink href="/">public site</NextLink>
        </Link>
        .
      </p>
      <Door state="chain" />
    </Gate>
  );
}
