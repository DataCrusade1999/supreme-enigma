import { test } from "node:test";
import assert from "node:assert/strict";
import { render, run, select } from "./ghcr-cleanup.mjs";

const NOW = Date.parse("2027-02-01T04:00:00Z");
const hex = (n) => n.toString(16).padStart(64, "0");
const digest = (n) => `sha256:${hex(n)}`;
const daysAgo = (n) => new Date(NOW - n * 24 * 60 * 60 * 1000).toISOString();

/** `count` images, 1 the oldest, each with one signature and its list. Built 2 days apart. */
function store(count) {
  const versions = [];
  const manifests = new Map();
  for (let n = 1; n <= count; n++) {
    const created = daysAgo(2 * (count - n) + 2);
    const signature = digest(1000 + n);
    versions.push({ id: n, digest: digest(n), tags: [hex(0xa000 + n), `unsigned-${hex(0xa000 + n)}`], created });
    versions.push({ id: 1000 + n, digest: signature, tags: [], created });
    versions.push({ id: 2000 + n, digest: digest(2000 + n), tags: [`sha256-${hex(n)}`], created });
    manifests.set(signature, { subject: { digest: digest(n) } });
  }
  return { versions, manifests };
}
const key = (n) => hex(0xa000 + n);
const pick = (s, options) => select({ ...s, inUse: [key(1)], keep: 10, now: NOW, ...options });
const ids = (selection) => selection.remove.map((v) => v.id);

test("the newest ones stay and an old image goes with its signatures, the image first", () => {
  const s = store(12);
  assert.deepEqual(ids(pick(s, { inUse: [key(12)] })), [2, 1, 1001, 2001, 1002, 2002]);
  assert.deepEqual(ids(pick(store(10), { inUse: [key(10)] })), []);
});

test("an image in use stays however old it is, and so do its signatures", () => {
  assert.deepEqual(ids(pick(store(12), { inUse: [key(1), key(12)] })), [2, 1002, 2002]);
});

test("a branch's tag protects the image it is on", () => {
  const s = store(12);
  s.versions.find((v) => v.id === 1).tags.push("main");
  assert.deepEqual(ids(pick(s, { inUse: ["main"] })), [2, 1002, 2002]);
});

test("it stops when what is in use isn't known", () => {
  assert.throws(() => pick(store(12), { inUse: [key(99)] }), /isn't known/);
  assert.throws(() => pick(store(12), { inUse: [] }), /No tag in use/);
});

test("it refuses to keep none", () => {
  for (const keep of [0, -1, NaN, 1.5]) assert.throws(() => pick(store(3), { keep }), /at least 1/);
});

test("an image less than a day old stays", () => {
  const s = store(3);
  for (const v of s.versions) v.created = daysAgo(0.5);
  assert.deepEqual(ids(pick(s, { keep: 1 })), []);
});

test("an old signature list goes with its image, and stays with an image that stays", () => {
  const s = store(3);
  for (const n of [1, 3]) {
    s.versions.push({ id: 3000 + n, digest: digest(3000 + n), tags: [], created: daysAgo(9) });
    s.manifests.set(digest(3000 + n), { manifests: [{ digest: digest(1000 + n) }] });
  }
  assert.deepEqual(ids(pick(s, { keep: 2, inUse: [key(3)] })), [1, 1001, 2001, 3001]);
});

test("signatures whose image went in an earlier run go, unless they are new", () => {
  const s = store(3);
  s.versions = s.versions.filter((v) => v.id !== 1);
  assert.deepEqual(ids(pick(s, { inUse: [key(3)] })), [1001, 2001]);
  for (const v of s.versions) v.created = daysAgo(0.5);
  assert.deepEqual(ids(pick(s, { inUse: [key(3)] })), []);
});

test("what it can't place is reported and never deleted", () => {
  const s = store(3);
  s.versions.push({ id: 7, digest: digest(7), tags: [`unsigned-${hex(7)}`], created: daysAgo(90) });
  s.versions.push({ id: 8, digest: digest(8), tags: [], created: daysAgo(90) });
  s.manifests.set(digest(8), { layers: [] });
  const selection = pick(s, { keep: 1, inUse: [key(3)] });
  assert.deepEqual(selection.unplaced.map((v) => v.id), [7, 8]);
  assert.ok(!ids(selection).includes(7) && !ids(selection).includes(8));
  assert.match(render("cms", selection, false).join("\n"), /Left alone.*unsigned-/);
});

/** GitHub's API and GHCR over a store, with `calls` recording the deletions. */
function server({ versions, manifests }, { fail } = {}) {
  const calls = [];
  const fetch = async (url, { method = "GET" } = {}) => {
    const reply = (body, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status });
    if (fail?.(url, method)) return reply({ message: "no" }, 500);
    const { hostname, pathname, searchParams } = new URL(url);
    if (method === "DELETE") return calls.push(Number(pathname.split("/").at(-1))), reply(null, 204);
    if (pathname === "/token") return reply({ token: "t" });
    if (hostname === "ghcr.io") return reply(manifests.get(pathname.split("/").at(-1)));
    const page = Number(searchParams.get("page"));
    return reply(versions.slice((page - 1) * 100, page * 100).map((v) => ({ id: v.id, name: v.digest, created_at: v.created, metadata: { container: { tags: v.tags } } })));
  };
  return { calls, fetch };
}
const options = { name: "cms", keep: 10, owner: "Owner", token: "t", now: NOW, log: () => {} };

test("it deletes only when told to, and reads every page", async () => {
  const s = store(40);
  const { calls, fetch } = server(s);
  const listed = await run({ ...options, fetch, inUse: [key(40)], remove: false });
  assert.equal(listed.images.length, 40);
  assert.deepEqual(calls, []);
  await run({ ...options, fetch, inUse: [key(40)], remove: true });
  assert.deepEqual(calls, ids(listed));
  assert.equal(calls.length, 90);
});

test("it deletes nothing when a manifest can't be read", async () => {
  const { calls, fetch } = server(store(12), { fail: (url) => url.includes("/manifests/") });
  await assert.rejects(run({ ...options, fetch, inUse: [key(12)], remove: true }), /500/);
  assert.deepEqual(calls, []);
});

test("it stops at the first deletion that fails, having logged the ones before it", async () => {
  const logged = [];
  const { calls, fetch } = server(store(12), { fail: (url, method) => method === "DELETE" && url.endsWith("/1") });
  await assert.rejects(run({ ...options, fetch, inUse: [key(12)], remove: true, log: (line) => logged.push(line) }), /DELETE/);
  assert.deepEqual(calls, [2]);
  assert.deepEqual(logged, [`Deleted ${digest(2)} ${key(2)} unsigned-${key(2)}`]);
});

test("the summary says what a dry run would delete", () => {
  const selection = pick(store(12), { inUse: [key(12)] });
  assert.match(render("cms", selection, false).join("\n"), /Would delete 2 image\(s\) and 4 signature entries/);
  assert.match(render("cms", selection, true).join("\n"), /^Deleted 2/m);
});
