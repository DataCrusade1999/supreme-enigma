import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const redact = (input) => spawnSync("bash", [".github/scripts/tf-redact.sh"], { input, encoding: "utf8" }).stdout;

test("hides Oracle IDs", () => {
  assert.equal(
    redact("oci_core_vcn.vpn: Refreshing state... [id=ocid1.vcn.oc1.us-sanjose-1.amaaaa_b-9]\n"),
    "oci_core_vcn.vpn: Refreshing state... [id=<ocid>]\n",
  );
  assert.equal(redact('"ocid1.tenancy.oc1..aaaa" -> "ocid1.user.oc1..bbbb"\n'), '"<ocid>" -> "<ocid>"\n');
});

test("hides a single address, the form the owner's home IP takes, and keeps ranges", () => {
  assert.equal(redact('- "203.0.113.7/32",\n'), '- "<ip>/32",\n');
  assert.equal(redact('"10.0.0.0/16" "0.0.0.0/0"\n'), '"10.0.0.0/16" "0.0.0.0/0"\n');
});

test("leaves a plan's JSON valid", () => {
  const plan = { resource_changes: [{ address: "oci_bastion_bastion.vpn", change: { actions: ["delete"], before: { id: "ocid1.bastion.oc1..a", list: ["203.0.113.7/32"] } } }] };
  const out = JSON.parse(redact(JSON.stringify(plan)));
  assert.equal(out.resource_changes[0].address, "oci_bastion_bastion.vpn");
  assert.deepEqual(out.resource_changes[0].change.before, { id: "<ocid>", list: ["<ip>/32"] });
});
