// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { mockClient } from "aws-sdk-client-mock";
import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";
import { dnsStatus } from "./model";
import { getDnsStore } from "./store";

const ddb = mockClient(DynamoDBDocumentClient);
const env = { VPN_TABLE_NAME: "bgm-looper-vpn", APP_AWS_REGION: "us-east-1" } as unknown as NodeJS.ProcessEnv;
const memEnv = { AUTHZ_MODE: "local" } as unknown as NodeJS.ProcessEnv;

beforeEach(() => {
  ddb.reset();
});

describe("DynamoDB DNS store", () => {
  it("gets pk dns with an eventually consistent read by default", async () => {
    ddb.on(GetCommand).resolves({});
    expect(await getDnsStore(env)!.read()).toBeNull();
    const inputs = ddb.commandCalls(GetCommand).map((c) => c.args[0].input);
    expect(inputs).toEqual([{ TableName: "bgm-looper-vpn", Key: { pk: "dns" }, ConsistentRead: false }]);
  });

  it("reads consistently when asked and returns the item", async () => {
    const item = { pk: "dns", collectedAt: 5 };
    ddb.on(GetCommand).resolves({ Item: item });
    expect(await getDnsStore(env)!.read({ consistent: true })).toEqual(item);
    expect(ddb.commandCalls(GetCommand)[0].args[0].input.ConsistentRead).toBe(true);
  });
});

describe("getDnsStore", () => {
  it("is null without config", () => {
    expect(getDnsStore({} as NodeJS.ProcessEnv)).toBeNull();
  });

  it("picks memory only off Vercel", () => {
    const dynamo = getDnsStore({ ...memEnv, VERCEL: "1", VPN_TABLE_NAME: "t", APP_AWS_REGION: "us-east-1" } as unknown as NodeJS.ProcessEnv);
    expect(dynamo).not.toBeNull();
    expect(dynamo).not.toBe(getDnsStore(memEnv));
    expect(getDnsStore({ ...memEnv, VERCEL: "1" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
});

describe("sample DNS store", () => {
  const site = (VERCEL_ENV: string) =>
    ({ VERCEL: "1", VERCEL_ENV, VPN_TABLE_NAME: "t", APP_AWS_REGION: "us-east-1" }) as unknown as NodeJS.ProcessEnv;

  it("gives dev and stage a report, without DynamoDB", async () => {
    const report = (await getDnsStore(site("preview"))!.read())!;
    expect(dnsStatus(report, Math.floor(Date.now() / 1000))).toBe("fresh");
    expect(ddb.commandCalls(GetCommand)).toHaveLength(0);
  });

  it("is never used in production", async () => {
    ddb.on(GetCommand).resolves({});
    expect(await getDnsStore(site("production"))!.read()).toBeNull();
    expect(ddb.commandCalls(GetCommand)).toHaveLength(1);
  });
});

describe("memory DNS store", () => {
  it("returns a fresh sample with full series", async () => {
    const report = (await getDnsStore(memEnv)!.read())!;
    expect(report.pk).toBe("dns");
    expect(report.hostname).toBe("exampleexample0000.dns.ashutosh-pandey.com");
    expect(dnsStatus(report, Math.floor(Date.now() / 1000))).toBe("fresh");
    expect(report.history.tenMin.queries).toHaveLength(144);
    expect(report.history.hourly.queries).toHaveLength(168);
    expect(report.history.hourly.blocked).toHaveLength(168);
    expect(report.history.tenMin.start % 600).toBe(0);
    expect(report.history.hourly.start % 3600).toBe(0);
  });
});
