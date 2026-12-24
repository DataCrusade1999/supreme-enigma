import type { Denial } from "../proxy";

/** Every code the proxy answers a refused API call with. */
export type Refusal = Denial | "unauthorized";

export const REFUSALS: Record<Refusal, string> = {
  unauthorized: "You've been signed out. Sign in again.",
  no_access: "Your account hasn't been approved yet.",
  forbidden: "This account can't open that.",
  no_grant: "That uses paid services, and needs a separate grant.",
  quota_exhausted: "You've used every run your grant allowed.",
  no_tool_grant: "You don't have access to that tool yet.",
  grant_expired: "Your grant for that has expired.",
  authorization_unavailable: "Access can't be checked right now.",
};

export function isRefusal(error: unknown): error is Refusal {
  return typeof error === "string" && Object.hasOwn(REFUSALS, error);
}

/** The `error` of an API answer in words. The proxy sends a code there, the
 * routes a message of their own. Null when there is none. */
export function errorText(error: unknown): string | null {
  if (isRefusal(error)) return REFUSALS[error];
  return typeof error === "string" ? error : null;
}

/** Whether the same request could work if it were sent again. */
export function canRetry(error: unknown): boolean {
  return !isRefusal(error) || error === "authorization_unavailable";
}
