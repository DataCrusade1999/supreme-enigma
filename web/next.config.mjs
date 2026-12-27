import { existsSync, readdirSync } from "node:fs";

// From web/, like lib/keystatic-reader.ts, which gets it from here. Only
// playwright.config.ts sets it.
const root = process.env.CONTENT_ROOT ?? "..";
// Git doesn't keep an empty folder, so with no posts there is none.
const posts = `${root}/content/blog`;

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The menu is a client component and can't read content/. A new post is a new
  // build, so asking here is enough. Empty means none.
  env: {
    CONTENT_ROOT: root,
    HAS_POSTS: existsSync(posts) && readdirSync(posts).some((file) => file.endsWith(".mdx")) ? "1" : "",
  },
  // The local authorizer (e2e only) loads Cedar's WASM build at runtime; bundling
  // it breaks the .wasm file lookup.
  serverExternalPackages: ["@cedar-policy/cedar-wasm"],
  // What reads content/ after the build: it lies outside this folder and is read
  // by path, so Next doesn't pack it by itself, and the reader finds nothing.
  // Only Vercel packs functions, and it builds from the repository's root;
  // anywhere else Next refuses a path that leaves this folder.
  outputFileTracingIncludes: process.env.VERCEL
    ? {
        "/": ["../content/**/*"],
        "/tools/newsletter-admin": ["../content/**/*"],
        "/api/newsletter/send": ["../content/**/*"],
      }
    : {},
  async redirects() {
    return [
      // The login page used to live under the looper's own route. Links to it
      // are already out in the world, so point them at the tool itself — the
      // proxy then sends anyone unauthenticated on to /login with ?next set,
      // and they land on the tool rather than a 404 after signing in.
      {
        source: "/tools/bgm-looper/login",
        destination: "/tools/bgm-looper",
        permanent: true,
      },
      // mta-sts. exists only for the mail policy in public/.well-known. Without
      // this it would be a second copy of the site.
      {
        source: "/:path((?!\\.well-known/).*)",
        has: [{ type: "host", value: "mta-sts.ashutosh-pandey.com" }],
        destination: "https://ashutosh-pandey.com/:path",
        permanent: true,
      },
    ];
  },
  async headers() {
    // No script-src: without 'unsafe-inline' it needs a per-request nonce,
    // which would make every static page dynamic. No form-action: the
    // newsletter form posts straight to Buttondown.
    const security = {
      source: "/:path*",
      headers: [
        {
          key: "Content-Security-Policy",
          value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
        },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=()",
        },
      ],
    };
    // dev.ashutosh-pandey.com and stage.ashutosh-pandey.com are public copies
    // of the site. A header rather than a robots.txt disallow: a crawler that
    // is blocked from fetching a page never sees a noindex on it, and can
    // still index the bare URL from links.
    if (process.env.VERCEL_ENV === "production") return [security];
    return [
      security,
      {
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
    ];
  },
};

export default nextConfig;
