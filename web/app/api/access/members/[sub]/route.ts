import { removeMember } from "@/lib/access-admin";
import { actingEmail, attempt, audit, changed, respond } from "@/lib/access-api";
import { sendEnded } from "@/lib/access-mail";

// Deletes the grants, signs them out everywhere, then takes them out of the group. If one
// fails they are still a member, so the change can be tried again.
export async function DELETE(_request: Request, { params }: { params: Promise<{ sub: string }> }) {
  const { sub } = await params;
  return respond(async () => {
    const { user, hadLive } = await removeMember(sub);
    audit({ by: await actingEmail(), op: "remove", target: user.email });
    if (hadLive === "unknown") return changed("Couldn't read the member's grants before removing them, so no email was sent.");
    return changed(hadLive ? await attempt(() => sendEnded(user, "the tools")) : null);
  });
}
