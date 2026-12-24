import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  // Runs after webServer is up; see the file for why.
  globalSetup: "./e2e/warm-up.ts",
  reporter: [["list"], ["json", { outputFile: "playwright-results.json" }]],
  use: {
    baseURL: "http://localhost:3100",
    // Whether the home page gets its 3D harbour depends on the machine, so the
    // tests take the drawings, which reduced motion always does. harbour.spec.ts
    // turns motion back on.
    contextOptions: { reducedMotion: "reduce" },
  },
  webServer: {
    command: "npm run build && npm run start -- -p 3100",
    url: "http://localhost:3100",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      COGNITO_DOMAIN: "https://login.invalid",
      COGNITO_CLIENT_ID: "e2e",
      COGNITO_USER_POOL_ID: "us-east-1_e2e",
      // Decisions come from the Cedar files in infra/modules/auth/cedar, evaluated
      // in-process; there is no Verified Permissions or Cognito under e2e.
      AUTHZ_MODE: "local",
      COOKIE_SECRET: "devsecret",
      // Sample posts and issues: content/ may have none.
      CONTENT_ROOT: "e2e/sample",
      // `next build` hard-fails without all three of these while collecting
      // page data for /api/keystatic/[...params] — dummy values are enough,
      // real ones are only needed to authenticate against GitHub.
      KEYSTATIC_GITHUB_CLIENT_ID: "dummy",
      KEYSTATIC_GITHUB_CLIENT_SECRET: "dummy",
      KEYSTATIC_SECRET: "dummy",
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
