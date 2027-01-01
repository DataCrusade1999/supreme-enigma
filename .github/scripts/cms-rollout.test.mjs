import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./cms-rollout.sh", import.meta.url));
const keyScript = fileURLToPath(new URL("./cms-build-key.sh", import.meta.url));
const OLD = "0".repeat(64);

// Stands in for the server: answer N comes from the file N, and the last one repeats.
// A file "fail" is a server that can't be reached. push-N is a push during that wait.
const CURL = `
curl() {
  echo "\${@: -1}" >> asked
  local n; n=$(wc -l < asked); n=$((n))
  if [ -e "push-$n" ]; then bash "push-$n" >/dev/null 2>&1; fi
  while [ ! -e "answer-$n" ]; do n=$((n - 1)); done
  if [ "$(cat "answer-$n")" = fail ]; then return 28; fi
  cat "answer-$n"
}
export -f curl
`;

/** A clone of a repo whose origin can move, as in a workflow run. */
function rollout(t, branch, answers, { push, seconds = "5" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "cms-rollout-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const origin = join(root, "origin");
  const cwd = join(root, "run");
  mkdirSync(join(origin, "cms"), { recursive: true });
  mkdirSync(join(origin, ".github/workflows"), { recursive: true });
  const id = ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"];
  const git = (dir, ...args) => execFileSync("git", [...id, ...args], { cwd: dir, stdio: "pipe" });
  writeFileSync(join(origin, "cms/Dockerfile"), "FROM a\n");
  writeFileSync(join(origin, ".github/workflows/cms.yml"), "one\n");
  git(origin, "init", "-q", "-b", branch);
  git(origin, "add", "-A");
  git(origin, "commit", "-qm", "one");
  git(root, "clone", "-q", "origin", "run");
  const key = execFileSync("bash", [keyScript, "HEAD"], { cwd, encoding: "utf8" }).trim();
  answers.forEach((a, i) => writeFileSync(join(cwd, `answer-${i + 1}`), a.replace("KEY", key)));
  if (push) {
    writeFileSync(join(cwd, "push-1"), `cd ../origin && echo two > ${push} && git add -A && git ${id.join(" ")} commit -qm two\n`);
  }
  const r = spawnSync("bash", ["-c", `${CURL} bash "$0" ${branch}`, script], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ROLLOUT_SECONDS: seconds, ROLLOUT_PAUSE: "0" },
  });
  const asked = () => readFileSync(join(cwd, "asked"), "utf8").trim().split("\n");
  return { ...r, key, asked };
}

const build = (key) => JSON.stringify({ build: key });

test("passes when the instance runs the run's own image", (t) => {
  const r = rollout(t, "dev", [build("KEY")]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(r.asked(), ["https://cms.dev.ashutosh-pandey.com/api/version"]);
});

test("keeps waiting through an old image, an unreachable server and an error page", (t) => {
  const r = rollout(t, "stage", [build(OLD), "fail", "<html>502</html>", build(null), build("KEY")], { seconds: "60" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.asked().length, 5);
});

test("asks production's address for main", (t) => {
  const r = rollout(t, "main", [build("KEY")]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(r.asked(), ["https://cms.ashutosh-pandey.com/api/version"]);
});

test("fails after the limit and names both keys", (t) => {
  const r = rollout(t, "dev", [build(OLD)], { seconds: "1" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^::error::/m);
  assert.ok(r.stdout.includes(OLD) && r.stdout.includes(r.key), r.stdout);
});

test("never prints an answer that isn't a build key", (t) => {
  const r = rollout(t, "dev", [build("x\n::warning::made up")], { seconds: "0" });
  assert.equal(r.status, 1);
  assert.doesNotMatch(r.stdout + r.stderr, /made up/);
});

test("leaves the check to the newer run when the branch gets another image", (t) => {
  const r = rollout(t, "dev", [build(OLD)], { push: "cms/Dockerfile", seconds: "60" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^::notice::/m);
});

test("still waits when a newer push leaves the image alone", (t) => {
  const r = rollout(t, "dev", [build(OLD), build(OLD), build("KEY")], { push: "page.tsx", seconds: "60" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.asked().length, 3);
  assert.doesNotMatch(r.stdout, /::notice::/);
});

test("refuses a branch without an instance", (t) => {
  const r = rollout(t, "feature", [build("KEY")]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /usage/);
});
