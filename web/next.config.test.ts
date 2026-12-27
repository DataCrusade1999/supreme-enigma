import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import nextConfig from "./next.config.mjs";

const header = async (name: string) => {
  const rules = (await nextConfig.headers?.()) ?? [];
  return rules
    .flatMap((rule) => rule.headers)
    .find((h) => h.key.toLowerCase() === name)?.value;
};

const robotsHeader = () => header("x-robots-tag");

describe("security headers", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(["production", "preview"])("are sent on %s", async (env) => {
    vi.stubEnv("VERCEL_ENV", env);
    const csp = await header("content-security-policy");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(await header("x-frame-options")).toBe("DENY");
    expect(await header("x-content-type-options")).toBe("nosniff");
    expect(await header("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(await header("permissions-policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
  });

  it("leave form-action open, since the newsletter form posts to Buttondown", async () => {
    expect(await header("content-security-policy")).not.toContain("form-action");
  });
});

describe("X-Robots-Tag", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is not sent on production, so the site stays indexable", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(await robotsHeader()).toBeUndefined();
  });

  it("tells crawlers not to index preview deployments (dev/stage)", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(await robotsHeader()).toBe("noindex");
  });
});

describe("the MTA-STS policy", () => {
  // Under mode: enforce, a mail server missing from the policy gets no mail.
  it("lists exactly the domain's mail servers", () => {
    const mx = (text: string, line: RegExp) => [...text.matchAll(line)].map((m) => m[1]).sort();
    const policy = readFileSync("public/.well-known/mta-sts.txt", "utf8");
    const terraform = readFileSync("../infra/prod/account/email.tf", "utf8");
    expect(policy).toMatch(/^version: STSv1\n/);
    expect(mx(policy, /^mx: (.+)$/gm)).toEqual(mx(terraform, /^\s+"\d+" = "(.+)"$/gm));
  });

  // Mail servers don't follow redirects when they fetch it.
  it("isn't redirected, unlike the rest of its host", async () => {
    const rules = (await nextConfig.redirects?.()) ?? [];
    const rule = rules.find((r) => r.has?.some((h) => h.value?.startsWith("mta-sts.")));
    const source = new RegExp(`^${rule!.source.replace(":path", "")}$`);
    const redirects = (path: string) => source.test(path);
    expect(["/", "/projects/a"].map(redirects)).toEqual([true, true]);
    expect(redirects("/.well-known/mta-sts.txt")).toBe(false);
  });
});
