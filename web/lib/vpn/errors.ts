import { isRefusal } from "../refusals";
import type { VpnError } from "./model";

const VPN_ERRORS: Record<VpnError["code"] | "not_configured", string> = {
  full: "Every address on the VPN is taken. Remove a device first.",
  conflict: "Something else changed the VPN at the same moment. Try again.",
  not_found: "That device isn't on the VPN any more.",
  bad_request: "The server didn't accept those values. Check them and try again.",
  not_configured: "The VPN isn't set up on this site.",
};

/** The reason in a VPN API answer, for ErrorText: a sentence, or the code of a
 * refusal. Null when the code gives none, as `internal` does. */
export function vpnError(error: unknown): string | null {
  if (isRefusal(error)) return error;
  return typeof error === "string" && Object.hasOwn(VPN_ERRORS, error) ? VPN_ERRORS[error as keyof typeof VPN_ERRORS] : null;
}
