import { describe, expect, it } from "vitest";
import { vpnError } from "./errors";

describe("vpnError", () => {
  it.each(["full", "conflict", "not_found", "bad_request", "not_configured"])("puts %s into words", (code) => {
    expect(vpnError(code)).toMatch(/^[A-Z].* .*\.$/);
  });

  it("leaves a refusal's code for ErrorText", () => {
    expect(vpnError("unauthorized")).toBe("unauthorized");
  });

  it.each(["internal", "constructor", undefined])("has no reason for %s", (error) => {
    expect(vpnError(error)).toBeNull();
  });
});
