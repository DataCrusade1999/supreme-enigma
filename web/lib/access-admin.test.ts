// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockClient } from "aws-sdk-client-mock";
import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";

vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({})) }));
vi.mock("./auth", () => ({ readSession: vi.fn() }));
import { readSession } from "./auth";
import { AccessError, approve, dismiss, grantAction, listUsers, markWelcomed, removeMember, revokeGrant } from "./access-admin";

const lambda = mockClient(LambdaClient);
const user = { sub: "f", username: "Google_f", email: "f@example.com", createdAt: "", groups: ["friends"] };

function answer(result: unknown, FunctionError?: string) {
  lambda.on(InvokeCommand).resolves({ Payload: Buffer.from(JSON.stringify(result)) as never, FunctionError });
}

const sent = () => {
  const { FunctionName, Payload } = lambda.commandCalls(InvokeCommand)[0].args[0].input;
  return { FunctionName, payload: JSON.parse(Buffer.from(Payload as Uint8Array).toString()) };
};

beforeEach(() => {
  lambda.reset();
  process.env.APP_AWS_REGION = "us-east-1";
  process.env.COOKIE_SECRET = "secret";
  vi.mocked(readSession).mockReturnValue({ idToken: "jwt" } as never);
});

describe("calling the access-admin function", () => {
  it("sends the operation, its input and the caller's ID token", async () => {
    answer({ user });
    expect(await approve("f")).toEqual(user);
    expect(sent()).toEqual({
      FunctionName: "bgm-looper-access-admin",
      payload: { token: "jwt", op: "approve", input: { sub: "f" } },
    });
  });

  it("calls nothing without a session", async () => {
    vi.mocked(readSession).mockReturnValue(null);
    await expect(approve("f")).rejects.toMatchObject({ status: 403 });
    expect(lambda.commandCalls(InvokeCommand)).toHaveLength(0);
  });

  it.each([403, 404, 409])("passes on a refusal with its %i", async (status) => {
    answer({ error: "no", status });
    const failed = dismiss("f");
    await expect(failed).rejects.toBeInstanceOf(AccessError);
    await expect(failed).rejects.toMatchObject({ message: "no", status });
  });

  it("throws a plain error when the function itself fails", async () => {
    answer({ errorMessage: "boom" }, "Unhandled");
    const failed = approve("f");
    await expect(failed).rejects.toThrow("boom");
    await expect(failed).rejects.not.toBeInstanceOf(AccessError);
  });

  it("listUsers returns the users", async () => {
    answer({ users: [{ ...user, status: "member", grants: [] }] });
    expect(await listUsers()).toEqual([{ ...user, status: "member", grants: [] }]);
  });

  it("markWelcomed sends the sub", async () => {
    answer({});
    await markWelcomed("f");
    expect(sent().payload).toMatchObject({ op: "markWelcomed", input: { sub: "f" } });
  });
});

describe("what each change reports", () => {
  it("removeMember says whether any grant was unexpired", async () => {
    const future = Math.floor(Date.now() / 1000) + 3600;
    answer({ user, before: [{ action: "moneyplanner:use", expiresAt: 1 }] });
    expect((await removeMember("f")).hadLive).toBe(false);
    answer({ user, before: [{ action: "moneyplanner:use", expiresAt: 1 }, { action: "newsdesk:ask", expiresAt: future }] });
    expect((await removeMember("f")).hadLive).toBe(true);
    answer({ user, before: null });
    expect((await removeMember("f")).hadLive).toBe("unknown");
  });

  it("revokeGrant returns the grant it removed", async () => {
    const row = { action: "newsdesk:ask", expiresAt: 5 };
    answer({ user, before: [{ action: "newsdesk:read", expiresAt: 5 }, row] });
    expect((await revokeGrant("f", "newsdesk:ask")).removed).toEqual(row);
    answer({ user, before: [] });
    expect((await revokeGrant("f", "newsdesk:ask")).removed).toBeNull();
    answer({ user, before: null });
    expect((await revokeGrant("f", "newsdesk:ask")).removed).toBe("unknown");
  });

  it("grantAction sends a metered grant with its limit and dates", async () => {
    const grant = { sub: "f", action: "newsdesk:ask" };
    answer({ user, grant, before: [], welcomed: false });
    const out = await grantAction({ sub: "f", action: "newsdesk:ask", limit: 20, expiresInDays: 7, note: "emailed", now: 1000 });
    expect(out).toEqual({ user, grant, opensTool: true, welcomed: false });
    expect(sent().payload).toMatchObject({
      op: "grant",
      input: { sub: "f", action: "newsdesk:ask", limit: 20, expiresAt: 1000 + 7 * 86400, grantedAt: 1000, note: "emailed" },
    });
  });

  it("grantAction sends no limit for a time-only key", async () => {
    answer({ user, grant: {}, before: [], welcomed: true });
    await grantAction({ sub: "f", action: "moneyplanner:use", limit: 5, expiresInDays: 7, now: 1000 });
    expect(sent().payload.input).toEqual({ sub: "f", action: "moneyplanner:use", expiresAt: 1000 + 7 * 86400, grantedAt: 1000 });
  });

  it.each([
    ["another key on the tool is unexpired", "newsdesk:refresh", [{ action: "newsdesk:ask", expiresAt: 1100 }], false],
    ["the same key is unexpired", "newsdesk:ask", [{ action: "newsdesk:ask", expiresAt: 1100 }], false],
    ["only another tool has one", "looper:process", [{ action: "newsdesk:ask", expiresAt: 1100 }], true],
    ["the key on the tool has expired", "newsdesk:refresh", [{ action: "newsdesk:ask", expiresAt: 1000 }], true],
    ["the old grants couldn't be read", "newsdesk:ask", null, false],
  ] as const)("grantAction, when %s", async (_label, action, before, opensTool) => {
    answer({ user, grant: {}, before, welcomed: true });
    expect((await grantAction({ sub: "f", action, limit: 5, expiresInDays: 7, now: 1000 })).opensTool).toBe(opensTool);
  });
});
