import { grantAction, markWelcomed } from "@/lib/access-admin";
import { actingEmail, attempt, audit, badRequest, changed, grantBody, respond } from "@/lib/access-api";
import { sendUpdate, sendWelcome } from "@/lib/access-mail";

export async function PUT(request: Request) {
  const parsed = grantBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest();
  return respond(async () => {
    const { user, grant, opensTool, welcomed } = await grantAction({ ...parsed.data, now: Math.floor(Date.now() / 1000) });
    audit({
      by: await actingEmail(),
      op: "grant",
      target: user.email,
      action: grant.action,
      limit: grant.limit,
      expiresAt: grant.expiresAt,
    });
    // The grant is saved by now. Nothing about the email may fail the change.
    // The saved grant goes back so the Access page can show it before its reload.
    if (welcomed) return changed(await attempt(() => sendUpdate(user, grant, opensTool)), { grant });
    const emailError = await attempt(() => sendWelcome(user, grant));
    if (emailError === null) {
      try {
        await markWelcomed(user.sub);
      } catch (err) {
        console.error("access: writing the welcome marker failed", err);
      }
    }
    return changed(emailError, { grant });
  });
}
