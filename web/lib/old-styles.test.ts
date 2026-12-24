import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { expect, it } from "vitest";

const WEB = join(__dirname, "..");

// The names, colours and fonts the site had before riso-tape. Tailwind drops a
// class it doesn't know without a word, so one that comes back shows as nothing.
const OLD = [
  /(?<![\w-])(?:bg|text|border|border-[trblxy]|decoration|divide|fill|stroke|outline|ring|ring-offset|shadow|caret|accent|placeholder|from|via|to)-(?:bg|fg|muted|line|accent|peak|surface|rule-heavy)(?![\w-])/,
  /(?<![\w-])font-(?:display|ui)(?![\w-])/,
  /--color-(?:bg|fg|muted|line|accent|peak|surface|rule-heavy)(?![\w-])/,
  /data-plain-paper/,
  /#146b64|#5ec8c0|#eceae5|#131311|instrument serif|ibm plex/i,
];

const files = ["app", "components", "lib", "content", ".storybook"]
  .flatMap((folder) =>
    readdirSync(join(WEB, folder), { recursive: true, encoding: "utf8" }).map((file) => join(folder, file)),
  )
  .filter((file) => /\.(tsx?|css)$/.test(file))
  // This file, and the emails, which have a look of their own.
  .filter((file) => !["old-styles.test.ts", "access-mail-layout.ts"].includes(file.split(sep).at(-1)!));

it("nothing uses the styles from before riso-tape", () => {
  const found = files.flatMap((file) =>
    readFileSync(join(WEB, file), "utf8")
      .split("\n")
      .flatMap((line, index) => (OLD.some((old) => old.test(line)) ? [`${file}:${index + 1} ${line.trim()}`] : [])),
  );
  expect(files.length).toBeGreaterThan(100);
  expect(found).toEqual([]);
});
