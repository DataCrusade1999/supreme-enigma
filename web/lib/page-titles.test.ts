// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { toolMetadata } from "./tool-metadata";

const APP = path.resolve(__dirname, "..", "app");
const HOME = path.join("(site)", "page.tsx");
const NAMES_ITSELF = /export (const metadata|(async )?function generateMetadata)\b/;

const pages = readdirSync(APP, { recursive: true, encoding: "utf8" }).filter(
  (file) => path.basename(file) === "page.tsx" && file !== HOME,
);

// A "use client" page can't export metadata, so its own folder's layout may do it.
it.each(pages)("%s has a title of its own", (page) => {
  const files = [page, path.join(path.dirname(page), "layout.tsx")].map((file) => path.join(APP, file));
  expect(files.some((file) => existsSync(file) && NAMES_ITSELF.test(readFileSync(file, "utf8")))).toBe(true);
});

it("names a tool as the hub does", () => {
  expect(toolMetadata("vpn")).toEqual({
    title: "VPN",
    description: "Add and remove WireGuard devices on the San Jose exit, and see when each last connected.",
  });
});
