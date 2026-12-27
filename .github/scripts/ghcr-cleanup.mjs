// Removes old images from one GHCR package (#802): keeps the newest ones and whatever
// an environment uses, and removes an image together with its signatures.
//
// Usage: node ghcr-cleanup.mjs [--delete] <package> <keep> <tag in use>...
// Without --delete it only lists. If a tag in use has no image, or anything can't be
// read, it stops before deleting. Needs GITHUB_TOKEN and GITHUB_REPOSITORY_OWNER.
//
// What is in a package, one "version" per digest:
// - an image, tagged with its build key, `unsigned-<key>` and, for the CMS, branches;
// - each signature, untagged, naming its image as its `subject`;
// - each image's list of signatures, tagged `sha256-<image digest>`. A new signature makes
//   a new list, and the one before it loses its tag.
import { pathToFileURL } from "node:url";
import { emit } from "./summary-lib.mjs";

const KEY = /^[0-9a-f]{64}$/;
const SIGNATURE_LIST = /^sha256-([0-9a-f]{64})$/;
const DAY = 24 * 60 * 60 * 1000;
const MANIFEST_TYPES = "application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json";

/**
 * versions: [{ id, digest, tags, created }]; manifests: Map of digest to manifest, for the
 * untagged ones. Returns the images with a decision each, the versions to delete in order,
 * and the ones it can't place, which are never deleted.
 */
export function select({ versions, manifests, inUse, keep, now }) {
  if (!Number.isInteger(keep) || keep < 1) throw new Error(`keep must be a whole number of at least 1, not ${keep}`);
  if (inUse.length === 0) throw new Error("No tag in use was given.");
  const used = new Set(
    inUse.map((tag) => {
      const image = versions.find((v) => v.tags.includes(tag));
      if (!image) throw new Error(`Nothing is tagged ${tag}, so what is in use isn't known. Get that branch's image built first.`);
      return image.digest;
    }),
  );

  const images = versions
    .filter((v) => v.tags.some((t) => KEY.test(t)))
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created))
    .map((v, i) => {
      const reason = used.has(v.digest) ? "in use" : i < keep ? `one of the newest ${keep}` : now - Date.parse(v.created) < DAY ? "less than a day old" : null;
      return { ...v, keep: reason !== null, reason: reason ?? "old" };
    });

  // The image a version belongs to, or undefined.
  const subject = (digest) => manifests.get(digest)?.subject?.digest;
  const owner = (v) => {
    const list = v.tags.map((t) => SIGNATURE_LIST.exec(t)).find(Boolean);
    if (list) return `sha256:${list[1]}`;
    if (v.tags.length > 0) return undefined;
    if (subject(v.digest)) return subject(v.digest);
    const owners = new Set((manifests.get(v.digest)?.manifests ?? []).map((m) => subject(m.digest)));
    return owners.size === 1 ? [...owners][0] : undefined;
  };

  const old = new Set(images.filter((i) => !i.keep).map((i) => i.digest));
  const present = new Set(versions.map((v) => v.digest));
  const signatures = [];
  const unplaced = [];
  for (const v of versions) {
    if (v.tags.some((t) => KEY.test(t))) continue;
    const image = owner(v);
    if (!image) unplaced.push(v);
    // Its image is going, or went in an earlier run that stopped halfway.
    else if (old.has(image) || (!present.has(image) && now - Date.parse(v.created) >= DAY)) signatures.push(v);
  }
  // Images first. Stopping halfway then leaves signatures of nothing, which the next run
  // removes, and never a finished image without its signatures.
  return { images, remove: [...images.filter((i) => !i.keep), ...signatures], unplaced };
}

export function render(name, { images, remove, unplaced }, deleted) {
  const short = (digest) => `\`${digest.slice(7, 19)}\``;
  const signatures = remove.length - images.filter((i) => !i.keep).length;
  const verb = deleted ? "Deleted" : "Would delete";
  return [
    `## ${name}`,
    "",
    remove.length === 0
      ? "Nothing to delete."
      : `${verb} ${remove.length - signatures} image(s) and ${signatures} signature entries.`,
    "",
    "| Image | Build key | Built | Decision | Why |",
    "| --- | --- | --- | --- | --- |",
    ...images.map((i) => {
      const key = i.tags.find((t) => KEY.test(t)).slice(0, 12);
      return `| ${short(i.digest)} | \`${key}\` | ${i.created.slice(0, 10)} | ${i.keep ? "keep" : `**${deleted ? "deleted" : "delete"}**`} | ${i.reason} |`;
    }),
    "",
    ...(unplaced.length > 0
      ? [`Left alone, as they aren't a finished image or its signature: ${unplaced.map((v) => (v.tags.length ? v.tags.map((t) => `\`${t}\``).join(", ") : short(v.digest))).join(", ")}.`, ""]
      : []),
  ];
}

export async function run({ name, keep, inUse, remove, owner, token, now = Date.now(), fetch = globalThis.fetch, log = console.log }) {
  const call = async (url, options = {}) => {
    const res = await fetch(url, options);
    if (!res.ok) throw new Error(`${options.method ?? "GET"} ${url}: ${res.status} ${(await res.text()).slice(0, 300)}`);
    return res;
  };
  const api = `https://api.github.com/users/${owner}/packages/container/${name}/versions`;
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" };

  const versions = [];
  for (let page = 1; ; page++) {
    const batch = await (await call(`${api}?per_page=100&page=${page}`, { headers })).json();
    versions.push(...batch.map((v) => ({ id: v.id, digest: v.name, tags: v.metadata.container.tags, created: v.created_at })));
    if (batch.length < 100) break;
  }

  // The packages are public, so reading a manifest needs only GHCR's anonymous token.
  const repo = `${owner.toLowerCase()}/${name}`;
  const { token: pull } = await (await call(`https://ghcr.io/token?service=ghcr.io&scope=repository:${repo}:pull`)).json();
  const manifests = new Map(
    await Promise.all(
      versions
        .filter((v) => v.tags.length === 0)
        .map(async (v) => {
          const res = await call(`https://ghcr.io/v2/${repo}/manifests/${v.digest}`, { headers: { Authorization: `Bearer ${pull}`, Accept: MANIFEST_TYPES } });
          return [v.digest, await res.json()];
        }),
    ),
  );

  const selection = select({ versions, manifests, inUse, keep, now });
  // One at a time and logged, so a run that fails halfway shows what is gone. An image that
  // a branch goes back to in these seconds can go too: that branch's run then fails, and
  // rerunning dev's builds it again.
  if (remove) {
    for (const v of selection.remove) {
      await call(`${api}/${v.id}`, { method: "DELETE", headers });
      log(`Deleted ${v.digest} ${v.tags.join(" ")}`.trimEnd());
    }
  }
  return selection;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = process.argv.slice(2);
  const remove = args[0] === "--delete";
  const [name, keep, ...inUse] = remove ? args.slice(1) : args;
  try {
    const selection = await run({ name, keep: Number(keep), inUse, remove, owner: process.env.GITHUB_REPOSITORY_OWNER, token: process.env.GITHUB_TOKEN });
    const summary = emit(render(name, selection, remove));
    // In the log too, since a run's summary can only be read on its page.
    if (process.env.GITHUB_STEP_SUMMARY) console.log(summary);
  } catch (error) {
    console.log(`::error::${name}: ${error.message}`);
    process.exitCode = 1;
  }
}
