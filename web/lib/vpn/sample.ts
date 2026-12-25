/** Dev, stage and pull request previews have no VPN server, so their VPN and DNS
 * pages show sample data. Vercel sets VERCEL_ENV; production's is "production". */
export function showsSampleData(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.VERCEL_ENV === "preview";
}
