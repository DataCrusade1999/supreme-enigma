import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { cookies } from "next/headers";
import { readSession } from "./auth";
import { awsCredentials } from "./aws";
import type { Grant } from "./authz/grants";
import { isUnexpired } from "./authz/grant-status";
import { toolAccess } from "./authz/tool-access";
import { GRANTS, type GrantKey } from "./route-gate";

// The site can't change users or grants itself. The function in
// infra/modules/access-admin does, after checking that the caller's ID token belongs to
// an owner, so code in a preview deployment can't do it on its own (#493). Every
// account's function has this name.
const FUNCTION_NAME = "bgm-looper-access-admin";

export type AccessUser = { sub: string; username: string; email: string; createdAt: string; groups: string[] };
export type AccessStatus = "owner" | "member" | "pending";

export class AccessError extends Error {
  constructor(
    message: string,
    readonly status: 403 | 404 | 409,
  ) {
    super(message);
  }
}

let client: LambdaClient | null = null;

async function call<T>(op: string, input: Record<string, unknown> = {}): Promise<T> {
  const secret = process.env.COOKIE_SECRET;
  const session = secret ? readSession(await cookies(), secret) : null;
  if (!session) throw new AccessError("not allowed", 403);
  client ??= new LambdaClient({ region: process.env.APP_AWS_REGION!, ...awsCredentials() });
  const out = await client.send(
    new InvokeCommand({
      FunctionName: FUNCTION_NAME,
      Payload: Buffer.from(JSON.stringify({ token: session.idToken, op, input })),
    }),
  );
  const payload = Buffer.from(out.Payload ?? []).toString();
  if (out.FunctionError) throw new Error(`access-admin ${op}: ${payload}`);
  const result = JSON.parse(payload);
  if (result.error) throw new AccessError(result.error, result.status);
  return result;
}

export async function listUsers(): Promise<(AccessUser & { status: AccessStatus; grants: Grant[] })[]> {
  return (await call<{ users: (AccessUser & { status: AccessStatus; grants: Grant[] })[] }>("list")).users;
}

export async function approve(sub: string): Promise<AccessUser> {
  return (await call<{ user: AccessUser }>("approve", { sub })).user;
}

export async function dismiss(sub: string): Promise<AccessUser> {
  return (await call<{ user: AccessUser }>("dismiss", { sub })).user;
}

// `before` is the grants the member held before the change, or null when they couldn't be
// read. They only choose which email to send, so that doesn't stop the change.
type Changed = { user: AccessUser; before: Grant[] | null };

export async function removeMember(sub: string): Promise<{ user: AccessUser; hadLive: boolean | "unknown" }> {
  const { user, before } = await call<Changed>("remove", { sub });
  const now = Math.floor(Date.now() / 1000);
  return { user, hadLive: before === null ? "unknown" : before.some((g) => isUnexpired(g, now)) };
}

export async function grantAction(p: {
  sub: string;
  action: GrantKey;
  limit?: number;
  expiresInDays: number;
  note?: string;
  now: number;
}): Promise<{ user: AccessUser; grant: Grant; opensTool: boolean; welcomed: boolean }> {
  const { user, grant, before, welcomed } = await call<Changed & { grant: Grant; welcomed: boolean }>("grant", {
    sub: p.sub,
    action: p.action,
    ...(GRANTS[p.action].metered ? { limit: p.limit ?? 20 } : {}),
    expiresAt: p.now + p.expiresInDays * 86400,
    grantedAt: p.now,
    ...(p.note ? { note: p.note } : {}),
  });
  const opensTool = before !== null && toolAccess(before, GRANTS[p.action].tool, p.now) === undefined;
  return { user, grant, opensTool, welcomed };
}

export async function revokeGrant(sub: string, action: GrantKey): Promise<{ user: AccessUser; removed: Grant | null | "unknown" }> {
  const { user, before } = await call<Changed>("revoke", { sub, action });
  return { user, removed: before === null ? "unknown" : (before.find((g) => g.action === action) ?? null) };
}

export async function markWelcomed(sub: string): Promise<void> {
  await call("markWelcomed", { sub });
}
