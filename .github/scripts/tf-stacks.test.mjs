import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./tf-stacks.sh", import.meta.url));
const run = (mode, env) => {
  const r = spawnSync("bash", [script, mode], { env: { ...process.env, ...env }, encoding: "utf8" });
  // err is stderr only: stdout is $GITHUB_OUTPUT, where an ::error:: line is silently dropped.
  return { rc: r.status, out: r.stdout.trim(), err: r.stderr };
};
const role = (stack, mode) => {
  const r = spawnSync("bash", [script, "role", stack, mode], { env: process.env, encoding: "utf8" });
  return { rc: r.status, out: r.stdout.trim(), err: r.stderr };
};
const resolve = (EVENT, BRANCH, INPUT = "") => run("resolve", { EVENT, BRANCH, INPUT });

test("push: dev applies dev/account then dev/app; stage stage/account then stage/app; main prod/account, prod/app, vpn, then cms", () => {
  assert.equal(resolve("push", "dev").out, "stacks=dev/account dev/app");
  assert.equal(resolve("push", "stage").out, "stacks=stage/account stage/app");
  assert.equal(resolve("push", "main").out, "stacks=prod/account prod/app vpn cms");
});

test("push from any other branch fails", () => {
  const r = resolve("push", "feature");
  assert.equal(r.rc, 1);
  assert.match(r.err, /applies only from dev, stage or main/);
});

test("dispatch: a stack runs only from the branch that owns it", () => {
  assert.equal(resolve("workflow_dispatch", "main", "prod/account").out, "stacks=prod/account");
  assert.equal(resolve("workflow_dispatch", "dev", "dev/account").out, "stacks=dev/account");
  assert.equal(resolve("workflow_dispatch", "dev", "dev/app").out, "stacks=dev/app");
  assert.equal(resolve("workflow_dispatch", "stage", "stage/account").out, "stacks=stage/account");
  assert.equal(resolve("workflow_dispatch", "stage", "stage/app").out, "stacks=stage/app");
  assert.equal(resolve("workflow_dispatch", "main", "prod/app").out, "stacks=prod/app");
  assert.equal(resolve("workflow_dispatch", "main", "vpn").out, "stacks=vpn");
  assert.equal(resolve("workflow_dispatch", "main", "cms").out, "stacks=cms");
  for (const [branch, input] of [
    ["dev", "vpn"], ["stage", "vpn"], ["dev", "cms"], ["stage", "cms"],
    ["dev", "prod/app"], ["dev", "envs/stage"], ["dev", "envs/dev"], ["stage", "prod/account"], ["stage", "envs/dev"], ["stage", "envs/stage"],
    ["dev", "prod/account"], ["main", "envs/dev"], ["dev", "stage/account"], ["main", "stage/account"],
    ["stage", "dev/account"], ["main", "dev/app"], ["dev", "shared"], ["main", "envs/main"],
  ]) {
    const r = resolve("workflow_dispatch", branch, input);
    assert.equal(r.rc, 1, `${input} on ${branch}`);
    assert.match(r.err, new RegExp(`${input} is not applied from ${branch}`));
  }
});

test("dispatch with an empty stack fails on every branch", () => {
  for (const branch of ["dev", "stage", "main"]) {
    const r = resolve("workflow_dispatch", branch, "");
    assert.equal(r.rc, 1, branch);
    assert.match(r.err, /::error::/, branch);
  }
});

test("plan: prod/account on PRs into dev and main", () => {
  assert.equal(run("plan", { BASE: "dev" }).out, "prod/account dev/account dev/app");
  assert.equal(run("plan", { BASE: "stage" }).out, "stage/account stage/app");
  assert.equal(run("plan", { BASE: "main" }).out, "prod/account prod/app vpn cms");
});

test("plan: a PR into dev plans prod/app last, only when its files changed", () => {
  const dev = (CHANGED) => run("plan", { BASE: "dev", CHANGED }).out;
  assert.equal(dev("infra/prod/app/main.tf"), "prod/account dev/account dev/app prod/app");
  assert.equal(dev("CHANGELOG.md\ninfra/modules/app/lambda.tf"), "prod/account dev/account dev/app prod/app");
  assert.equal(dev("infra/prod/account/app.tf\ninfra/modules/nonprod-app/main.tf"), "prod/account dev/account dev/app");
  assert.equal(run("plan", { BASE: "stage", CHANGED: "infra/prod/app/main.tf" }).out, "stage/account stage/app");
});

test("plan: a PR into dev plans an Oracle stack only when its files or the sign-in changed, before prod/app, whose early plan can fail", () => {
  const dev = (CHANGED) => run("plan", { BASE: "dev", CHANGED }).out;
  assert.equal(dev("infra/vpn/network.tf"), "prod/account dev/account dev/app vpn");
  assert.equal(dev("CHANGELOG.md\n.github/scripts/oci-login.sh"), "prod/account dev/account dev/app vpn cms");
  assert.equal(dev("infra/vpn/network.tf\ninfra/prod/app/main.tf"), "prod/account dev/account dev/app vpn prod/app");
  assert.equal(dev(".github/scripts/tf-as.sh"), "prod/account dev/account dev/app vpn cms");
  assert.equal(dev("infra/cms/server/setup.sh"), "prod/account dev/account dev/app cms");
  assert.equal(dev("infra/cms/dns.tf\ninfra/prod/app/main.tf"), "prod/account dev/account dev/app cms prod/app");
  // The CMS server gets the VPN agent's Python packages.
  assert.equal(dev("infra/vpn/agent/requirements.txt"), "prod/account dev/account dev/app vpn cms");
  assert.equal(dev("cms/package.json\ndocs/infra/cms/notes.md"), "prod/account dev/account dev/app");
  assert.equal(dev("docs/infra/vpn/notes.md"), "prod/account dev/account dev/app");
  assert.equal(run("plan", { BASE: "stage", CHANGED: "infra/vpn/network.tf" }).out, "stage/account stage/app");
});

test("role: each stack maps to its account's role", () => {
  const prod = "arn:aws:iam::223376380711:role/bgm-looper-tf-apply-prod";
  assert.equal(role("prod/account", "apply").out, prod);
  assert.equal(role("prod/app", "apply").out, prod);
  assert.equal(role("vpn", "apply").out, prod);
  assert.equal(role("cms", "apply").out, prod);
  for (const s of ["prod/account", "prod/app", "vpn", "cms"]) {
    assert.equal(role(s, "plan").out, "arn:aws:iam::223376380711:role/bgm-looper-tf-plan", s);
  }
  assert.equal(role("dev/app", "apply").out, "arn:aws:iam::624586968135:role/bgm-looper-tf-apply");
  assert.equal(role("stage/account", "plan").out, "arn:aws:iam::792682047320:role/bgm-looper-tf-plan");
});

test("role: an unknown stack fails", () => {
  const r = role("bogus", "apply");
  assert.equal(r.rc, 1);
  assert.match(r.err, /::error::no role for bogus/);
});

// envs/dev and envs/stage predate the nonprod accounts (#397); shared, envs/main and
// nonprod/* are the paths before #477 renamed them.
test("role: old stack names have no role", () => {
  for (const s of ["envs/dev", "envs/stage", "shared", "envs/main", "nonprod/dev/account", "nonprod/stage/env"]) {
    for (const mode of ["plan", "apply"]) {
      const r = role(s, mode);
      assert.equal(r.rc, 1, `${s} ${mode}`);
      assert.match(r.err, new RegExp(`::error::no role for ${s}`));
    }
  }
});

test("drift: the branch:stack pairs", () => {
  assert.equal(run("drift", {}).out, "main:prod/account main:prod/app main:vpn main:cms dev:dev/account dev:dev/app stage:stage/account stage:stage/app");
});
