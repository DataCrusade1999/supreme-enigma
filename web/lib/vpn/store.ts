import { ConditionalCheckFailedException, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { awsCredentials } from "../aws";
import { DEFAULT_DESIRED, VpnError, type Desired, type Peer, type ServerReport } from "./model";
import { showsSampleData } from "./sample";

export interface VpnStore {
  /** Eventually consistent unless `consistent`: dashboard polls don't need a strong
   * read, and the version condition on `writeDesired` is what guards a write. */
  read(opts?: { consistent?: boolean }): Promise<{ desired: Desired; server: ServerReport | null }>;
  /** False when the stored version is not `expectedVersion`; throws for any other failure. */
  writeDesired(next: Desired, expectedVersion: number): Promise<boolean>;
}

let doc: DynamoDBDocumentClient | null = null;

function client(): DynamoDBDocumentClient {
  return (doc ??= DynamoDBDocumentClient.from(
    new DynamoDBClient({ region: process.env.APP_AWS_REGION!, ...awsCredentials() }),
    { marshallOptions: { removeUndefinedValues: true } },
  ));
}

// The web role may only get and put `desired`. `server` belongs to the VM's agent.
function dynamoStore(table: string): VpnStore {
  const get = async (pk: "desired" | "server", consistent: boolean) =>
    (await client().send(new GetCommand({ TableName: table, Key: { pk }, ConsistentRead: consistent }))).Item;
  return {
    async read({ consistent = false } = {}) {
      const [desired, server] = await Promise.all([get("desired", consistent), get("server", consistent)]);
      return {
        desired: (desired as Desired | undefined) ?? structuredClone(DEFAULT_DESIRED),
        server: (server as ServerReport | undefined) ?? null,
      };
    },
    async writeDesired(next, expectedVersion) {
      const condition =
        expectedVersion === 0
          ? { ConditionExpression: "attribute_not_exists(pk)" }
          : {
              ConditionExpression: "#v = :v",
              ExpressionAttributeNames: { "#v": "version" },
              ExpressionAttributeValues: { ":v": expectedVersion },
            };
      try {
        await client().send(new PutCommand({ TableName: table, Item: next, ...condition }));
        return true;
      } catch (err) {
        if (err instanceof ConditionalCheckFailedException) return false;
        throw err;
      }
    },
  };
}

// e2e has no AWS. Same guard as the local authorizer: never on a deployment.
let memoryDesired: Desired = structuredClone(DEFAULT_DESIRED);

export function resetMemoryVpnStore(): void {
  memoryDesired = structuredClone(DEFAULT_DESIRED);
}

const memoryStore: VpnStore = {
  async read() {
    const now = Math.floor(Date.now() / 1000);
    return {
      desired: structuredClone(memoryDesired),
      server: {
        pk: "server",
        publicKey: "TESTSERVERKEYTESTSERVERKEYTESTSERVERKEY0000=",
        endpoint: "203.0.113.10:51820",
        appliedVersion: memoryDesired.version,
        lastSeen: now,
        certNotAfter: now + 365 * 86400,
        error: null,
        peers: {},
      },
    };
  },
  async writeDesired(next, expectedVersion) {
    if (memoryDesired.version !== expectedVersion) return false;
    memoryDesired = structuredClone(next);
    return true;
  },
};

const samplePeer = (id: string, name: string, address: string): Peer => ({
  id,
  name,
  publicKey: btoa(name.padEnd(32, ".")),
  address,
  createdAt: 1_764_547_200,
  settingsVersion: 1,
});

const SAMPLE_PHONE = samplePeer("sample-phone", "Sample phone", "10.66.66.2");
const SAMPLE_LAPTOP = samplePeer("sample-laptop", "Sample laptop", "10.66.66.3");

// View only: a change held in one server instance's memory would be missing from the next.
const sampleStore: VpnStore = {
  async read() {
    const now = Math.floor(Date.now() / 1000);
    return {
      desired: { ...structuredClone(DEFAULT_DESIRED), version: 1, peers: [SAMPLE_PHONE, SAMPLE_LAPTOP] },
      server: {
        pk: "server",
        publicKey: "TESTSERVERKEYTESTSERVERKEYTESTSERVERKEY0000=",
        endpoint: "203.0.113.10:51820",
        appliedVersion: 1,
        lastSeen: now,
        certNotAfter: now + 365 * 86400,
        error: null,
        peers: {
          [SAMPLE_PHONE.publicKey]: { latestHandshake: now - 40, rxBytes: 310_000_000, txBytes: 2_400_000_000 },
          [SAMPLE_LAPTOP.publicKey]: { latestHandshake: now - 2 * 86400, rxBytes: 95_000_000, txBytes: 720_000_000 },
        },
      },
    };
  },
  async writeDesired() {
    return false;
  },
};

export function getVpnStore(env: NodeJS.ProcessEnv = process.env): VpnStore | null {
  if (env.AUTHZ_MODE === "local" && !env.VERCEL) return memoryStore;
  if (showsSampleData(env)) return sampleStore;
  const table = env.VPN_TABLE_NAME;
  return table ? dynamoStore(table) : null;
}

/** Reads, applies `change`, and writes under the version it read. One retry on a
 * lost race; a second loss throws `conflict`. Errors from `change` pass through.
 * `change` also gets the `server` report from the same read. */
export async function mutateDesired(
  store: VpnStore,
  change: (d: Desired, server: ServerReport | null) => Desired,
): Promise<Desired> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { desired, server } = await store.read({ consistent: true });
    const next = change(desired, server);
    if (await store.writeDesired(next, desired.version)) return next;
  }
  throw new VpnError("conflict");
}
