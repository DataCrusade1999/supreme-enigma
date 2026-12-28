import { readFile } from 'node:fs/promises';

// The server signs in to AWS outside the container and replaces this file every 30 minutes,
// so the container has no key or certificate. With an expiration, the AWS SDK calls this
// again shortly before it.
export async function awsCredentials() {
  const file = process.env.AWS_CREDENTIALS_JSON!;
  const { AccessKeyId, SecretAccessKey, SessionToken, Expiration } = JSON.parse(await readFile(file, 'utf8'));
  return {
    accessKeyId: AccessKeyId as string,
    secretAccessKey: SecretAccessKey as string,
    sessionToken: SessionToken as string,
    expiration: new Date(Expiration),
  };
}
