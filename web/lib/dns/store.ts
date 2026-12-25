import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";
import { awsCredentials } from "../aws";
import { showsSampleData } from "../vpn/sample";
import type { DnsReport } from "./model";

export interface DnsStore {
  /** Eventually consistent unless `consistent`: the dashboard polls, so a stale read is harmless. */
  read(opts?: { consistent?: boolean }): Promise<DnsReport | null>;
}

let doc: DynamoDBDocumentClient | null = null;

function client(): DynamoDBDocumentClient {
  return (doc ??= DynamoDBDocumentClient.from(
    new DynamoDBClient({ region: process.env.APP_AWS_REGION!, ...awsCredentials() }),
    { marshallOptions: { removeUndefinedValues: true } },
  ));
}

// The web role only reads `dns`; the VM's agent writes it.
function dynamoStore(table: string): DnsStore {
  return {
    async read({ consistent = false } = {}) {
      const out = await client().send(
        new GetCommand({ TableName: table, Key: { pk: "dns" }, ConsistentRead: consistent }),
      );
      return (out.Item as DnsReport | undefined) ?? null;
    },
  };
}

const HOUR = 3600;
const TEN_MIN = 600;

/** A day of ten-minute buckets and a week of hourly ones, aligned to their step. */
function sampleSeries(now: number, step: number, count: number, base: number): DnsReport["history"]["tenMin"] {
  const start = Math.floor(now / step) * step - (count - 1) * step;
  const queries = Array.from({ length: count }, (_, i) => base + ((i * 37) % 23));
  const blocked = queries.map((q) => Math.floor(q * 0.27));
  return { start, step, queries, blocked };
}

// For e2e, which has no AWS, and for dev and stage, which have no VPN server.
const memoryStore: DnsStore = {
  async read() {
    const now = Math.floor(Date.now() / 1000);
    return {
      pk: "dns",
      collectedAt: now,
      hostname: "exampleexample0000.dns.ashutosh-pandey.com",
      mode: "both",
      dnsdist: true,
      unbound: true,
      upstream: "unbound",
      tlsNotAfter: now + 60 * 86400,
      tlsRenewedAt: now - 30 * 86400,
      pihole: {
        queries24h: 4200,
        blocked24h: 1134,
        cached24h: 1500,
        blocklistDomains: 120000,
        gravityUpdatedAt: now - 3 * 86400,
        imageCreatedAt: now - 20 * 86400,
        topBlocked: [
          { domain: "ads.example.com", count: 310 },
          { domain: "tracker.example.net", count: 204 },
          { domain: "telemetry.example.org", count: 98 },
        ],
      },
      dot: { queries24h: 3900, refused24h: 12, rateLimited24h: 0, distinctSources24h: 3, latencyAvgUs: 8200 },
      vm: {
        load5Pct: 4,
        memUsedMb: 410,
        memTotalMb: 1024,
        diskUsedGb: 9,
        diskTotalGb: 47,
        uptimeS: 12 * 86400,
        rebootPending: false,
        month: new Date(now * 1000).toISOString().slice(0, 7),
        txBytesMonth: 2_500_000_000,
      },
      history: {
        tenMin: sampleSeries(now, TEN_MIN, 144, 20),
        hourly: sampleSeries(now - HOUR, HOUR, 168, 120),
      },
    };
  },
};

export function getDnsStore(env: NodeJS.ProcessEnv = process.env): DnsStore | null {
  if ((env.AUTHZ_MODE === "local" && !env.VERCEL) || showsSampleData(env)) return memoryStore;
  const table = env.VPN_TABLE_NAME;
  return table ? dynamoStore(table) : null;
}
