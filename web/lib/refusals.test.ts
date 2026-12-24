import { describe, expect, it } from "vitest";
import { canRetry, errorText, isRefusal } from "./refusals";

describe("errorText", () => {
  it.each([
    ["quota_exhausted", "You've used every run your grant allowed."],
    ["unauthorized", "You've been signed out. Sign in again."],
    ["no_access", "Your account hasn't been approved yet."],
  ])("puts the proxy's %s into words", (code, text) => {
    expect(errorText(code)).toBe(text);
  });

  it("keeps a route's own message", () => {
    expect(errorText("already pinned")).toBe("already pinned");
  });

  it.each([undefined, null, 5, { message: "x" }])("has no words for %o", (error) => {
    expect(errorText(error)).toBeNull();
  });
});

it("doesn't take an object's built-in property for a code", () => {
  expect(isRefusal("constructor")).toBe(false);
});

describe("canRetry", () => {
  it.each(["quota_exhausted", "grant_expired", "unauthorized"])("is false after %s", (code) => {
    expect(canRetry(code)).toBe(false);
  });

  it.each(["authorization_unavailable", "refresh failed", undefined])("is true after %s", (error) => {
    expect(canRetry(error)).toBe(true);
  });
});
