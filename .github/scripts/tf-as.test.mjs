import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Stands in for GitHub's token endpoint and AWS; the parameter holds $STORED.
const STUBS = `
curl() { echo '{"value":"token"}'; }
aws() {
  case "$1 $2" in
    "sts assume-role-with-web-identity") echo '{"AccessKeyId":"id","SecretAccessKey":"key","SessionToken":"session"}' ;;
    "ssm get-parameter") case "$*" in *vercel_api_token*) echo vercel-token; return ;; esac; [ -n "$STORED" ] || return 254; echo "$STORED" ;;
  esac
}
export -f curl aws
`;

function run(stored, secret) {
  return spawnSync("bash", ["-c", `${STUBS} bash .github/scripts/tf-as.sh dev/app plan echo ran`], {
    encoding: "utf8",
    env: {
      ...process.env,
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: "t",
      ACTIONS_ID_TOKEN_REQUEST_URL: "https://example.test/?a=b",
      GITHUB_RUN_ID: "1",
      STORED: stored,
      TF_VAR_alert_email: secret,
    },
  });
}

test("runs the command when the masked address is the stored one", () => {
  const r = run("owner@example.test", "owner@example.test");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), "ran");
});

for (const [name, stored, secret] of [
  ["differs from the stored one", "new@example.test", "old@example.test"],
  ["is empty", "new@example.test", ""],
  ["can't be checked", "", "old@example.test"],
]) {
  test(`stops before the command, naming no address, when the masked address ${name}`, () => {
    const r = run(stored, secret);
    assert.notEqual(r.status, 0);
    assert.doesNotMatch(r.stdout, /ran/);
    assert.doesNotMatch(r.stdout + r.stderr, /@example\.test/);
  });
}

// A home that already holds a session, so tf-as.sh skips the sign-in (oci-login.test.mjs covers it).
function runOracle(stack, command) {
  const home = mkdtempSync(join(tmpdir(), "tf-as-"));
  const session = join(home, ".oci/sessions/personal-oci");
  mkdirSync(session, { recursive: true });
  writeFileSync(join(session, "token"), "t");
  const r = spawnSync("bash", ["-c", `${STUBS} bash .github/scripts/tf-as.sh ${stack} plan bash -c '${command}'`], {
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: home,
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: "t",
      ACTIONS_ID_TOKEN_REQUEST_URL: "https://example.test/?a=b",
      GITHUB_RUN_ID: "1",
      STORED: "owner@example.test",
      TF_VAR_alert_email: "owner@example.test",
    },
  });
  rmSync(home, { recursive: true });
  return r;
}

for (const stack of ["vpn", "cms"]) {
  test(`${stack}: hides Oracle IDs on both streams and keeps them apart`, () => {
    const r = runOracle(stack, "echo out ocid1.vcn.oc1..a; echo err ocid1.vcn.oc1..b >&2");
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), "out <ocid>");
    assert.match(r.stderr, /^err <ocid>$/m);
  });

  test(`${stack}: passes the Vercel token in, masked`, () => {
    const r = runOracle(stack, '[ "$TF_VAR_vercel_api_token" = vercel-token ] && echo passed');
    assert.equal(r.stdout.trim(), "passed", r.stderr);
    assert.match(r.stderr, /^::add-mask::vercel-token$/m);
  });

  test(`${stack}: keeps the command's exit code, which says whether a plan has changes`, () => {
    for (const code of [0, 1, 2]) assert.equal(runOracle(stack, `exit ${code}`).status, code);
  });
}
