import { ConditionalCheckFailedException, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { awsCredentials } from "../aws";
import type { GrantKey } from "../route-gate";

export { isLive, isUnexpired } from "./grant-status";

export type Grant = {
  sub: string;
  action: GrantKey;
  email: string;
  /** Present only for metered keys. */
  limit?: number;
  used?: number;
  /** Epoch seconds. */
  expiresAt: number;
  grantedAt: number;
  note?: string;
};

/** What the site may do with grants: read them and count a use. Everything else goes
 * through lib/access-admin.ts. */
export interface GrantStore {
  get(sub: string, action: GrantKey): Promise<Grant | null>;
  /** Takes one use of a metered grant the caller has just read and found unexpired.
   * False when there is none left or the row is gone; throws for any other failure. */
  consume(grant: Grant): Promise<boolean>;
  /** Grants only; never the welcome marker. */
  list(sub: string): Promise<Grant[]>;
}

// A row in the grants table that records the user was sent the welcome email
// (infra/modules/access-admin). It has the same key shape as a grant and is never
// listed as one.
const WELCOMED = "_welcomed";

let doc: DynamoDBDocumentClient | null = null;

function client(): DynamoDBDocumentClient {
  return (doc ??= DynamoDBDocumentClient.from(
    new DynamoDBClient({ region: process.env.APP_AWS_REGION!, ...awsCredentials() }),
  ));
}

function dynamoStore(table: string): GrantStore {
  return {
    async get(sub, action) {
      const out = await client().send(new GetCommand({ TableName: table, Key: { sub, action }, ConsistentRead: true }));
      return (out.Item as Grant | undefined) ?? null;
    },
    // The role may name only sub, action and used in an update (CountUses in Terraform),
    // so the limit goes in as a value.
    async consume(grant) {
      try {
        await client().send(
          new UpdateCommand({
            TableName: table,
            Key: { sub: grant.sub, action: grant.action },
            UpdateExpression: "SET #used = #used + :one",
            ConditionExpression: "#used < :limit",
            ExpressionAttributeNames: { "#used": "used" },
            ExpressionAttributeValues: { ":one": 1, ":limit": grant.limit ?? 0 },
          }),
        );
        return true;
      } catch (err) {
        if (err instanceof ConditionalCheckFailedException) return false;
        throw err;
      }
    },
    async list(sub) {
      const out = await client().send(
        new QueryCommand({
          TableName: table,
          KeyConditionExpression: "#sub = :sub",
          ExpressionAttributeNames: { "#sub": "sub" },
          ExpressionAttributeValues: { ":sub": sub },
          ConsistentRead: true,
        }),
      );
      return ((out.Items as Grant[] | undefined) ?? []).filter((g) => (g.action as string) !== WELCOMED);
    },
  };
}

function notConfigured(): never {
  throw new Error("grants: ACCESS_GRANTS_TABLE is not set");
}

const unconfigured: GrantStore = {
  get: async () => notConfigured(),
  consume: async () => notConfigured(),
  list: async () => notConfigured(),
};

// e2e has no AWS, so nobody there holds a grant. Same guard as the local authorizer:
// never on a deployment.
const noGrants: GrantStore = {
  get: async () => null,
  consume: async () => false,
  list: async () => [],
};

export function getGrantStore(env: NodeJS.ProcessEnv = process.env): GrantStore {
  if (env.AUTHZ_MODE === "local" && !env.VERCEL) return noGrants;
  const table = env.ACCESS_GRANTS_TABLE;
  return table ? dynamoStore(table) : unconfigured;
}
