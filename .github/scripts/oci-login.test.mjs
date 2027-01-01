import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Stands in for GitHub's token endpoint, Parameter Store and Oracle, which answers $ORACLE.
// It records what Oracle got, so a test can check where the secret went.
const STUBS = `
curl() {
  case "$*" in
    *audience=*) cat >/dev/null; echo '{"value":"github-token"}' ;;
    *) printf '%s\\n' "$*" > "$HOME/oracle-args"; cat > "$HOME/oracle-stdin"; echo "$ORACLE" ;;
  esac
}
aws() {
  echo '{"Parameters":[
    {"Name":"/bgm-looper/terraform/oci_client_id","Value":"the-id"},
    {"Name":"/bgm-looper/terraform/oci_client_secret","Value":"the-secret"},
    {"Name":"/bgm-looper/terraform/oci_domain_url","Value":"https://oracle.test"},
    {"Name":"/bgm-looper/terraform/oci_tenancy_id","Value":"ocid1.tenancy.oc1..t"}]}' | sed "s/$MISSING/other/"
}
export -f curl aws
`;

function login(oracle, missing = "none") {
  const home = mkdtempSync(join(tmpdir(), "oci-login-"));
  const r = spawnSync("bash", ["-c", `${STUBS} bash .github/scripts/oci-login.sh`], {
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: home,
      GITHUB_ACTIONS: "true",
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: "t",
      ACTIONS_ID_TOKEN_REQUEST_URL: "https://example.test/?a=b",
      ORACLE: oracle,
      MISSING: missing,
    },
  });
  const read = (f) => (existsSync(join(home, f)) ? readFileSync(join(home, f), "utf8") : null);
  const files = {
    config: read(".oci/config"),
    token: read(".oci/sessions/personal-oci/token"),
    args: read("oracle-args"),
    stdin: read("oracle-stdin"),
  };
  rmSync(home, { recursive: true });
  return { ...r, ...files };
}

test("writes the session as the profile infra/vpn uses", () => {
  const r = login('{"token":"the-session"}');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.token, "the-session");
  assert.match(r.config, /^\[personal-oci\]$/m);
  assert.match(r.config, /^tenancy=ocid1\.tenancy\.oc1\.\.t$/m);
  assert.match(r.config, /^fingerprint=([0-9a-f]{2}:){15}[0-9a-f]{2}$/m);
});

test("masks the secret and both tokens, and prints them nowhere else", () => {
  const r = login('{"token":"the-session"}');
  const lines = (r.stdout + r.stderr).split(/\r?\n/);
  for (const value of ["the-secret", "github-token", "the-session"]) {
    assert.deepEqual(lines.filter((l) => l.includes(value)), [`::add-mask::${value}`], value);
  }
  assert.equal(r.stdout, "", "stdout belongs to the command tf-as.sh runs");
});

test("sends the secret through stdin, never as an argument", () => {
  const r = login('{"token":"the-session"}');
  assert.match(r.stdin, /user = "the-id:the-secret"/);
  assert.doesNotMatch(r.args, /the-secret/);
});

test("refuses to run outside GitHub Actions, where it would replace the owner's Oracle profile", () => {
  const r = spawnSync("bash", [".github/scripts/oci-login.sh"], { encoding: "utf8", env: { ...process.env, GITHUB_ACTIONS: "" } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /runs only in GitHub Actions/);
});

test("names a parameter that isn't stored", () => {
  const r = login('{"token":"the-session"}', "oci_domain_url");
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /::error::\/bgm-looper\/terraform\/oci_domain_url is not in Parameter Store/);
});

test("a refusal fails with Oracle's reason and leaves no session", () => {
  const r = login('{"error":"unauthorized_client","error_description":"no rule matched ocid1.user.oc1..u"}');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /::error::Oracle refused the sign-in: unauthorized_client: no rule matched <ocid>/);
  assert.equal(r.token, null);
});
