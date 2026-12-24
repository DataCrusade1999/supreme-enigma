/** The host emails link to and name: production's domain, dev's and stage's
 * own subdomains, and a feature-branch preview's deployment URL (#541). */
export function siteHost(): string {
  if (process.env.VERCEL_ENV !== "preview") return "ashutosh-pandey.com";
  const branch = process.env.VERCEL_GIT_COMMIT_REF;
  if (branch === "dev" || branch === "stage") return `${branch}.ashutosh-pandey.com`;
  return process.env.VERCEL_URL ?? "ashutosh-pandey.com";
}
