import path from "node:path";
import { createReader } from "@keystatic/core/reader";
import config from "../keystatic.config";

/** content/ is at the root of the repository. The browser tests read sample posts
 * instead: next.config.mjs fills CONTENT_ROOT in when the site is built. */
export function getReader() {
  return createReader(path.join(process.cwd(), process.env.CONTENT_ROOT ?? ".."), config);
}
