"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { Link } from "@datacrusade1999/riso-tape/react";
import { errorText } from "../../lib/refusals";

/** The words for an API's error, after `what` failed if that is given. When the
 * session has ended they link to the sign-in page, which comes back to this one.
 * It opens a new tab, so nothing typed or waiting here is lost. */
export function ErrorText({ what, error }: { what?: string; error: string | null }) {
  const pathname = usePathname();
  return (
    <>
      {what}
      {what && error ? " " : null}
      {error === "unauthorized" ? (
        <>
          You&apos;ve been signed out.{" "}
          <Link inline asChild>
            <NextLink href={`/login?next=${pathname ?? "/tools"}`} target="_blank">Sign in again</NextLink>
          </Link>{" "}
          (opens a new tab).
        </>
      ) : (
        errorText(error)
      )}
    </>
  );
}
