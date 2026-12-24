import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./lambda-build-key.sh", import.meta.url));

/** A repo with the two inputs of the key and one file that isn't one. */
function repo(t) {
  const cwd = mkdtempSync(join(tmpdir(), "build-key-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd, stdio: "pipe" });
  const commit = (path, text) => {
    mkdirSync(join(cwd, path, ".."), { recursive: true });
    writeFileSync(join(cwd, path), text);
    git("add", "-A");
    git("commit", "-qm", path);
  };
  const run = (rev) => spawnSync("bash", [script, rev], { cwd, encoding: "utf8" });
  git("init", "-q", "-b", "dev");
  commit("lambda/Dockerfile", "FROM a\n");
  commit(".github/workflows/deploy.yml", "one\n");
  commit("web/page.tsx", "one\n");
  return { git, commit, run, key: (rev = "HEAD") => run(rev).stdout.trim() };
}

test("the key is one sha256, usable in an image tag", (t) => {
  assert.match(repo(t).key(), /^[0-9a-f]{64}$/);
});

test("a promotion's merge commit has the key of what it merged", (t) => {
  const { git, commit, key } = repo(t);
  git("branch", "stage");
  commit("lambda/Dockerfile", "FROM b\n");
  git("checkout", "-q", "stage");
  git("merge", "-q", "--no-ff", "-m", "promote", "dev");
  assert.notEqual(git("rev-parse", "stage").toString(), git("rev-parse", "dev").toString());
  assert.equal(key("stage"), key("dev"));
});

test("a change to lambda/ or to deploy.yml makes a new key, any other change doesn't", (t) => {
  const { commit, key } = repo(t);
  const first = key();
  commit("web/page.tsx", "two\n");
  assert.equal(key(), first);
  commit("lambda/Dockerfile", "FROM b\n");
  const second = key();
  assert.notEqual(second, first);
  commit(".github/workflows/deploy.yml", "two\n");
  assert.notEqual(key(), second);
});

test("reverting a change brings the old key back", (t) => {
  const { commit, key } = repo(t);
  const first = key();
  commit("lambda/Dockerfile", "FROM b\n");
  commit("lambda/Dockerfile", "FROM a\n");
  assert.equal(key(), first);
});

test("an unknown commit fails and prints no key", (t) => {
  const r = repo(t).run("nope");
  assert.notEqual(r.status, 0);
  assert.equal(r.stdout, "");
});
