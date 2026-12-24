"use client";
import { Suspense } from "react";
import NextLink from "next/link";
import { useSearchParams } from "next/navigation";
import { Button, Link } from "@datacrusade1999/riso-tape/react";
import { Door, Gate } from "../../components/tools/Door";
import { toolNameFor } from "../../lib/route-gate";
import { SIGN_IN_NOTE } from "../../lib/theme-script";

// The hub, not a tool: a sign-in with no destination hasn't said where it's going, and
// the copy below promises every tool opens — landing on one of them picks for
// the visitor. A visit that *did* say (a `next`) still goes straight through.
const FALLBACK = "/tools";

// Null rather than the fallback when `next` is missing or off-origin, so the
// caller can tell "go here" from "we don't know where you were headed" — the
// destination strip only renders for the former.
//
// `full` and `pathname` are both returned because they have different jobs:
// the redirect has to carry any query and hash through, while toolNameFor()
// matches prefixes on a "/" boundary, so `/keystatic?path=posts` would match
// nothing if it were handed the composite string. Splitting here keeps
// route-gate a pure-pathname helper, the way proxy.ts already calls it.
function parseNext(
  v: string | null,
): { full: string; pathname: string } | null {
  if (!v) return null;
  try {
    const url = new URL(v, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    return {
      full: url.pathname + url.search + url.hash,
      pathname: url.pathname,
    };
  } catch {
    return null;
  }
}

const ERRORS: Record<string, string> = {
  state: "That sign-in expired or came from another tab. Try again.",
  denied: "Sign-in was cancelled.",
  failed: "Sign-in failed. Try again.",
};

/** For the script in <head>, which opens the door on the next tool page. */
function leaveNote() {
  try {
    sessionStorage.setItem(SIGN_IN_NOTE, String(Date.now()));
  } catch {
    // Storage is blocked: the door stays as it is.
  }
}

function LoginForm() {
  const searchParams = useSearchParams();
  const next = parseNext(searchParams.get("next"));
  const destination = next ? toolNameFor(next.pathname) : null;
  const error = ERRORS[searchParams.get("error") ?? ""] ?? null;
  const href = `/api/auth/login?next=${encodeURIComponent(next?.full ?? FALLBACK)}`;

  return (
    <>
      {destination ? (
        <p className="flex flex-wrap gap-x-2 text-[1.375rem]">
          <span>Continuing to</span>
          <strong>{destination}</strong>
        </p>
      ) : null}
      <p className="max-w-[46ch]">
        {destination
          ? "Sign in with Google to continue."
          : "Sign in with Google to open the tools you have access to."}
      </p>
      {error ? (
        <p role="alert" className="tool-error">
          {error}
        </p>
      ) : null}
      {/* A plain link, not a fetch: the sign-in is a chain of full-page
        * redirects through Cognito and back to /api/auth/callback. */}
      <Button asChild variant="primary">
        <a href={href} onClick={leaveNote} data-look="0">
          Sign in
        </a>
      </Button>
      <Door state={error ? "shut" : "ajar"} />
    </>
  );
}

export default function LoginPage() {
  return (
    <Gate title="Sign in">
      <Suspense fallback={<Door state="ajar" />}>
        <LoginForm />
      </Suspense>
      <p className="text-base">
        Everything else (projects, writing, resume) is{" "}
        <Link inline asChild>
          <NextLink href="/">open, over here</NextLink>
        </Link>
        .
      </p>
    </Gate>
  );
}
