// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { mockClient } from "aws-sdk-client-mock";
import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { getGrantStore, isLive, isUnexpired, type Grant } from "./grants";

const ddb = mockClient(DynamoDBDocumentClient);
const env = { ACCESS_GRANTS_TABLE: "grants", APP_AWS_REGION: "us-east-1" } as unknown as NodeJS.ProcessEnv;
const grant: Grant = { sub: "u1", action: "newsdesk:ask", email: "a@example.com", limit: 20, used: 3, expiresAt: 2000, grantedAt: 1000 };

beforeEach(() => ddb.reset());

describe("DynamoDB grant store", () => {
  it("gets a row by sub and action", async () => {
    ddb.on(GetCommand).resolves({ Item: grant });
    expect(await getGrantStore(env).get("u1", "newsdesk:ask")).toEqual(grant);
    expect(ddb.commandCalls(GetCommand)[0].args[0].input).toEqual({ TableName: "grants", Key: { sub: "u1", action: "newsdesk:ask" }, ConsistentRead: true });
  });

  it("returns null for a missing row", async () => {
    ddb.on(GetCommand).resolves({});
    expect(await getGrantStore(env).get("u1", "newsdesk:ask")).toBeNull();
  });

  // The role may name only sub, action and used in an update (CountUses in Terraform).
  // Naming limit or expiresAt here, even in the condition, is refused by AWS.
  it("consumes one use while used < limit, naming no attribute but used", async () => {
    ddb.on(UpdateCommand).resolves({});
    expect(await getGrantStore(env).consume(grant)).toBe(true);
    expect(ddb.commandCalls(UpdateCommand)[0].args[0].input).toEqual({
      TableName: "grants",
      Key: { sub: "u1", action: "newsdesk:ask" },
      UpdateExpression: "SET #used = #used + :one",
      ConditionExpression: "#used < :limit",
      ExpressionAttributeNames: { "#used": "used" },
      ExpressionAttributeValues: { ":one": 1, ":limit": 20 },
    });
  });

  it("returns false when the condition fails: the last use went to another request", async () => {
    ddb.on(UpdateCommand).rejects(new ConditionalCheckFailedException({ message: "failed", $metadata: {} }));
    expect(await getGrantStore(env).consume(grant)).toBe(false);
  });

  it("rethrows any other DynamoDB error, so the proxy fails closed", async () => {
    ddb.on(UpdateCommand).rejects(new Error("ProvisionedThroughputExceededException"));
    await expect(getGrantStore(env).consume(grant)).rejects.toThrow("Provisioned");
  });

  it("reads a user's rows consistently", async () => {
    ddb.on(QueryCommand).resolves({ Items: [] });
    await getGrantStore(env).list("u1");
    expect(ddb.commandCalls(QueryCommand)[0].args[0].input.ConsistentRead).toBe(true);
  });

  it("never lists the welcome marker or an unknown key", async () => {
    ddb.on(QueryCommand).resolves({ Items: [grant, { sub: "u1", action: "_welcomed", at: 5 }, { sub: "u1", action: "x", used: 1 }] });
    expect((await getGrantStore(env).list("u1")).map((g) => g.action)).toEqual(["newsdesk:ask"]);
  });

  it("throws when the table name is missing", async () => {
    await expect(getGrantStore({} as unknown as NodeJS.ProcessEnv).get("u1", "newsdesk:ask")).rejects.toThrow("ACCESS_GRANTS_TABLE");
  });
});

describe("the store without AWS (AUTHZ_MODE=local)", () => {
  it("holds no grants", async () => {
    const store = getGrantStore({ AUTHZ_MODE: "local" } as unknown as NodeJS.ProcessEnv);
    expect(await store.get("u1", "newsdesk:ask")).toBeNull();
    expect(await store.list("u1")).toEqual([]);
    expect(await store.consume(grant)).toBe(false);
  });

  it("is never used on Vercel", async () => {
    await expect(getGrantStore({ AUTHZ_MODE: "local", VERCEL: "1" } as unknown as NodeJS.ProcessEnv).get("u1", "newsdesk:ask")).rejects.toThrow(
      "ACCESS_GRANTS_TABLE",
    );
  });
});

describe("isLive and isUnexpired", () => {
  it("is false for a metered grant that is used up", () => {
    expect(isLive({ ...grant, used: 20 }, 1500)).toBe(false);
  });

  it("is true for a metered grant with uses left", () => {
    expect(isLive(grant, 1500)).toBe(true);
  });

  it("is true for an unexpired time-only grant", () => {
    const g: Grant = { sub: "u1", action: "newsdesk:read", email: "", expiresAt: 2000, grantedAt: 1000 };
    expect(isLive(g, 1999)).toBe(true);
    expect(isUnexpired(g, 1999)).toBe(true);
  });

  it("is false once expired, at the expiry second included", () => {
    const g: Grant = { sub: "u1", action: "newsdesk:read", email: "", expiresAt: 2000, grantedAt: 1000 };
    expect(isLive(g, 2000)).toBe(false);
    expect(isUnexpired(g, 2000)).toBe(false);
    expect(isLive(grant, 2001)).toBe(false);
  });
});
