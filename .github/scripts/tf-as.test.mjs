import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

// Stands in for GitHub's token endpoint and AWS; the parameter holds $STORED.
const STUBS = `
curl() { echo '{"value":"token"}'; }
aws() {
  case "$1 $2" in
    "sts assume-role-with-web-identity") echo '{"AccessKeyId":"id","SecretAccessKey":"key","SessionToken":"session"}' ;;
    "ssm get-parameter") [ -n "$STORED" ] || return 254; echo "$STORED" ;;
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
