import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Pictures of every page for looking at, not a test suite: the name of the file
// it matches keeps it out of `npm run test:e2e`.
export default defineConfig({ ...base, testMatch: "screenshots.ts", reporter: "list" });
