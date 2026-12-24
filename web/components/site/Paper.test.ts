import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const DIR = join(__dirname, "../../public/paper");

it("the paper's images stay under 250 KB together, and each one is used", () => {
  const files = readdirSync(DIR);
  const css = readFileSync(join(__dirname, "../../app/globals.css"), "utf8");
  expect(files.filter((file) => !css.includes(`/paper/${file}`))).toEqual([]);
  expect(files.reduce((sum, file) => sum + statSync(join(DIR, file)).size, 0)).toBeLessThan(250_000);
});
