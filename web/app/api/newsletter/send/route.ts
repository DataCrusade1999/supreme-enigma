import { NextResponse } from "next/server";
import { getReader } from "../../../../lib/keystatic-reader";
import { isIssueSent, sendIssue } from "../../../../lib/buttondown";
import { siteHost } from "../../../../lib/site/host";
import { withFullAddresses } from "../../../../lib/site/pictures";

// Sends in flight on this instance, keyed by slug. `isIssueSent` alone can't stop
// a double-click or a second admin tab: two requests can both pass it before
// either creates the email, and a send is irreversible. Between instances, the
// idempotency key `sendIssue` sends stops an identical request (#131).
const inFlight = new Set<string>();

const inProgress = () =>
  NextResponse.json({ error: "A send for this issue is already in progress" }, { status: 409 });

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const slug = (payload as { slug?: unknown } | null)?.slug;
  if (!slug || typeof slug !== "string") {
    return NextResponse.json({ error: "Missing slug" }, { status: 400 });
  }

  // Claimed before any further await, so nothing can interleave between the
  // check and the claim.
  if (inFlight.has(slug)) {
    return inProgress();
  }
  inFlight.add(slug);

  try {
    const reader = getReader();
    const entry = await reader.collections.newsletter.read(slug);
    if (!entry) {
      return NextResponse.json({ error: "Issue not found" }, { status: 404 });
    }

    let alreadySent: boolean;
    try {
      alreadySent = await isIssueSent(slug);
    } catch (err) {
      // Never fall through to a send on an unverified status — an unreachable
      // Buttondown must read as "unknown", not "safe to send".
      const message = err instanceof Error ? err.message : "unknown error";
      return NextResponse.json(
        { error: `Status check failed: ${message}` },
        { status: 502 },
      );
    }

    if (alreadySent) {
      return NextResponse.json(
        { error: "This issue has already been sent" },
        { status: 409 },
      );
    }

    const body = withFullAddresses(await entry.content(), siteHost());
    try {
      const outcome = await sendIssue({ slug, subject: entry.title, body });
      if (outcome === "in_progress") return inProgress();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Send failed";
      return NextResponse.json({ error: message }, { status: 502 });
    }

    return NextResponse.json({ ok: true });
  } finally {
    inFlight.delete(slug);
  }
}
