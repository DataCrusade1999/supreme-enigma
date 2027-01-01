# CMS admin over the VPN Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the owner signs in to all three CMS admin panels over the VPN, each instance has its API tokens, and a restore and a copy have worked on the real server.

**Architecture:** one PR, then live steps. Pi-hole gives VPN devices the CMS server's private address, and one firewall rule on the VPN server lets them reach it on port 443. Both are in `infra/vpn/pihole/`, which `ops.sh pihole install` already puts on the running server.

**Tech Stack:** Pi-hole v6 (podman), firewalld, Terraform 1.15.1, bash; the Strapi and Caddy of stage 4.

**Spec:** `docs/superpowers/specs/2026-12-16-strapi-cms-design.md`, "Admin access over WireGuard", "Copying prod content to dev and stage". Issue #880, stage 5 of #671.

## What was settled first (2027-01-01)

- **The firewall rule needs a priority.** Without one, firewalld puts the `reject` of `10.0.0.0/16` before any `accept`. `priority="-1"` puts it in front.
- **The rule goes in `pihole/setup.sh`, not in `cloud-init.yaml.tftpl`** as the spec says. That script runs at first boot and from `ops.sh pihole install`, so the running server and a rebuilt one get the same rule from one place.
- **The VPN server's `user_data` has to be packed differently.** 124 of Oracle's 32,000 bytes are left. Compressing the whole document once, as `infra/cms` does, brings it to about 19,000. The running server ignores `metadata`, so the plan stays `No changes`.
- **Sign-in behind Caddy is ready:** Strapi trusts the proxy (`proxy.koa`), and `check-rules.sh` covers `/admin` from the VPN's address.
- **Phones on Private DNS get the private address too**, even off the VPN, because dnsdist asks Pi-hole first. Off the VPN the three names then don't load on that phone. Nothing on the site uses them from a browser, so this is accepted.
- **While Pi-hole is off** (`ops.sh pihole off`), the names lead to the public address and the panel answers 404.
- **Today's only backup is older than any account.** Restoring it would remove the accounts and tokens, so the test takes a new one first.

Left for later stages: the webhook and preview secrets and Vercel's variables (stages 6 and 8), and `ops.sh cms back` (#878).

## Global Constraints

- Nothing is done on the live VPN server without the owner's OK. No WireGuard key, DNS hostname or device setting changes, and no device is paired again.
- Costs nothing.
- No password or token passes through Claude, a log, a screenshot or a command line. The owner types them.
- `infra/vpn` and `infra/cms` plan `No changes`.
- The repo is public: no owner's address, no Oracle ID.
- The CMS server's private address is `10.0.1.10`. Names: `cms.ashutosh-pandey.com`, `cms.dev.ashutosh-pandey.com`, `cms.stage.ashutosh-pandey.com`.
- Content is written in production. It is copied to dev and stage, never back, and only production has a backup.

## The owner's part

| When | What |
|---|---|
| Before Task 3 | OK the merge and the change on the live VPN server, and sign in to Oracle |
| Task 4 | On the VPN, create three admin accounts in one sitting, with passwords from Bitwarden |
| Task 4 | Create two tokens in each panel and paste each into `ops.sh cms token` |
| Task 5 | Upload one normal picture in production, and OK the restore and the copy |

Tasks 1 and 2 can be paused. Tasks 3 to 5 shouldn't be: until the accounts exist, any device on the VPN could create the first one.

## Review Focus

- `pihole install` runs while Pi-hole is off: the firewall rule is added and Pi-hole stays off. (Task 1)
- `pihole install` runs twice: one copy of the rule. (Task 1)
- A token is pasted with a line break or a space after it, or only half of it: trimmed, or refused with nothing stored. (Task 2)
- The token is stored but the server can't be reached: the message says so and how to finish. (Task 2)
- Custom names already set in Pi-hole's admin page would be replaced by the new setting: looked up before the install. (Task 3)

---

### Task 1: The names, the firewall rule and the packing

**Files:**
- Modify: `infra/vpn/pihole/pihole.container`, `infra/vpn/pihole/setup.sh`, `infra/vpn/instance.tf`, `scripts/ops.sh` (`remote_checks`)
- Test: `infra/vpn/pihole/test.sh`, `infra/vpn/tests/user_data.tftest.hcl`

**Interfaces:**
- Produces: the rule `rule priority="-1" family="ipv4" destination address="10.0.1.10/32" port port="443" protocol="tcp" accept` in policy `wg-out`.

- [ ] **Step 1: Failing tests.** In `test.sh`, the `firewall-cmd` stand-in takes `--policy=wg-out` with its own rule files. Checks: after `setup.sh` the permanent and the runtime set each hold the rule once; still once after a second run; also there when Pi-hole is masked; `pihole.container` names all three hosts with `10.0.1.10`. In the Terraform test, `length(oci_core_instance.vpn.metadata.user_data) < 24000`.
- [ ] **Step 2:** `bash infra/vpn/pihole/test.sh` and `terraform -chdir=infra/vpn test`. Expected: FAIL on the new checks only.
- [ ] **Step 3: Implement.** `setup.sh` step 4 adds the rule as it adds `dns` and `http` (query, then `--permanent` add), before its reload. `pihole.container`: `Environment="FTLCONF_dns_hosts=10.0.1.10 cms.ashutosh-pandey.com cms.dev.ashutosh-pandey.com cms.stage.ashutosh-pandey.com"`. `instance.tf`: `base64gzip(local.user_data)` in `metadata` and in the precondition.
- [ ] **Step 4: `ops.sh health --deep`** reports whether the rule is there, and whether `dig @10.66.66.1 cms.ashutosh-pandey.com` says `10.0.1.10` (WARN while Pi-hole is off).
- [ ] **Step 5:** both tests again. Expected: PASS. Commit.

### Task 2: `ops.sh cms token`, and the runbooks

**Files:**
- Modify: `scripts/ops.sh`, `docs/runbooks/cms.md`, `docs/runbooks/vpn.md`, the spec (the two changes above), `.claude/rules/cms.md`, `CHANGELOG.md`
- Test: `scripts/test-ops.sh`

**Interfaces:**
- Produces: `ops.sh cms token <dev|stage|prod> <site|draft>`. It asks for the token without showing it, stores it as a `SecureString` in that account's `/cms/SITE_TOKEN` or `/cms/DRAFT_TOKEN`, and restarts the instance, which hands it to Caddy.

- [ ] **Step 1: Failing tests,** with stand-ins for `aws` and `cms_run`: a bad instance or kind exits 2; no terminal exits 2; anything but 256 characters of `0-9a-f` is refused and `aws` isn't called; a token with a trailing space or carriage return is stored trimmed; the right profile and name are used; the token is in neither the output nor `aws`'s arguments; no file stays behind; a failed restart says the token is stored and names the command to finish.
- [ ] **Step 2:** `bash scripts/test-ops.sh`. Expected: FAIL, `cms takes`.
- [ ] **Step 3: Implement** `cms_token INSTANCE KIND`, hidden input as in `cms_sign`, the value given to `aws ssm put-parameter` through `--cli-input-json file://` from a 0600 temporary file, `--overwrite`, then `systemctl --user restart cms.service` as the instance's user. Add it to the help and the menu.
- [ ] **Step 4:** the test again. Expected: PASS.
- [ ] **Step 5: Runbooks.** `cms.md`: opening the panel, what to check on a 404 (Pi-hole off, a cached name, the browser's secure DNS), tokens and rotating them, a restore, a copy, and "write content in production". `vpn.md`: the rule, the names, the new size. Commit.
- [ ] **Step 6: PR into `dev`** (`Closes #880` only once Task 5 is done, so `Part of #880` here). Gates: `Tests`, `Shell tests`, `Oracle Terraform`, a plan that says `No changes` for `vpn` and `cms`, and `/code-review` at medium effort. Merge with the owner's OK.

### Task 3: Open the path on the live VPN server

- [ ] **Step 1: Look first** (read-only): `ops.sh health --deep` passes but for the two new checks (the CMS rule FAIL, the name WARN); `pihole-FTL --config dns.hosts` is empty, or its entries go into `pihole.container`; the number of VPN devices, and that the dashboard says full tunnel with DNS `10.66.66.1`.
- [ ] **Step 2: Try the rule in memory only.** Add it without `--permanent`. From the owner's PC on the VPN, with the address pinned: `10.0.1.10:443` answers `/admin` with 200; `10.0.1.10:22` and `10.0.0.114:853` are refused. Expected: exactly that. If not, remove the rule and stop.
- [ ] **Step 3: `ops.sh pihole install`** from the merged commit. DNS goes through the fallback for about a minute. Then `ops.sh cms install`, which brings `cms-restart.sh`.
- [ ] **Step 4: Check.** `health --deep` passes with the two new lines; the three names give `10.0.1.10` on the VPN; ads are still blocked; the owner's phone still works without a change; off the VPN `/admin` is 404.
- [ ] **To undo:** remove the rule from `wg-out` (runtime and `--permanent`), and run `ops.sh pihole install` from the commit before.

### Task 4: Accounts and tokens

- [ ] **Step 1:** `/admin/init` says `hasAdmin: false` on all three, so nobody was faster.
- [ ] **Step 2 (owner):** create the account on production, stage and dev. Then `/admin/init` says `true` on all three.
- [ ] **Step 3 (owner):** in each panel, Settings → API Tokens: `site` and `draft`, both read-only, no expiry. Paste each into `ops.sh cms token`.
- [ ] **Step 4: Check on the server,** by status code only, with each instance's own files: no token 401; site token 404 for an unknown type; site token with `status=draft` 403; draft token with `status=draft` 404; another instance's token 401.

### Task 5: The test restore and the test copy

- [ ] **Step 1 (owner):** upload one normal picture (over 1 KB) in production. It loads from CloudFront.
- [ ] **Step 2: Restore.** Run `cms-backup.sh` as `cms-prod`, and note the new file's name. The owner then renames the picture. Run `cms-restore.sh`. Expected: it names the new backup; the picture has its old name; the owner can sign in; both tokens still work.
- [ ] **Step 3: Copy.** `sudo /opt/cms/cms-copy.sh dev`. Expected: the picture is in dev's panel and loads from dev's own address; dev's account and tokens still work; production is unchanged.
- [ ] **Step 4: Clean up and close.** The owner deletes the test picture on both. `cms status` and `health --deep` pass, and the drift check says `No changes`. Tick #880, close it, and leave the stage's note on #671.
