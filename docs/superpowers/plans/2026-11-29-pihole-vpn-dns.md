# Pi-hole on the VPN VM Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pi-hole answers DNS for VPN clients at `10.66.66.1`, and `ops.sh pihole off` swaps it for a firewalld forward to `1.1.1.1` without any device config changing.

**Architecture:** A Podman quadlet runs Pi-hole on host networking, bound to `wg0`. A oneshot `dns-fallback.service`, which conflicts with it, adds runtime firewalld rich rules that DNAT `10.66.66.1:53` to `1.1.1.1`. One VM-side script, `pihole-ctl`, switches modes and checks them. `ops.sh` calls it over SSH. Cloud-init and `ops.sh pihole install` ship the same files from `infra/vpn/pihole/`.

**Tech Stack:** bash, systemd, Podman quadlet, firewalld, Pi-hole v6 (`docker.io/pihole/pihole:latest`), Terraform `templatefile`, Next.js/Vitest (one default).

**Spec:** `docs/superpowers/specs/2026-11-29-pihole-vpn-dns-design.md`

## Global Constraints

- No cost: no new Oracle or AWS resources, no paid image or list.
- Tunnel address `10.66.66.1`, VPN subnet `10.66.66.0/24`, fallback upstream `1.1.1.1`, Pi-hole upstreams `1.1.1.1;1.0.0.1`.
- DNS and admin reachable only from `10.66.66.0/24` on zone `wg`. The firewalld `public` zone and the OCI security list are unchanged.
- No secret in the repo, cloud-init, Terraform state or command output. The admin password is generated on the VM.
- Files under `infra/vpn/pihole/` are embedded with LF line endings, as `agent_files` are.
- `base64encode(local.user_data)` stays ≤ 32,000 bytes (measured 29,284 after #639, so 2,716 bytes left).
- Fallback rules are exactly these two, runtime-only, in zone `wg`:
  - `rule family="ipv4" destination address="10.66.66.1" forward-port port="53" protocol="udp" to-port="53" to-addr="1.1.1.1"`
  - the same with `protocol="tcp"`.
- Start limits: `RestartSec=5`, `TimeoutStartSec=120`, `StartLimitBurst=3`, `StartLimitIntervalSec=600`. The interval must stay > burst × (timeout + `RestartSec`).
- Writing rule: plain prose in docs and commits. Commits end with `Signed-off-by: Ashutosh Pandey <ashutosh.pandeyhlr007@gmail.com>`.

## Review Focus

1. A firewalld reload while Pi-hole is off drops the forward, and every device loses DNS. `check` must say FAIL, and `setup.sh` must re-add the rules after its own reload (Task 2 tests).
2. `pihole-ctl on` when Pi-hole will not start must end in fallback mode with exit 1, never with neither mode active (Task 2 test).
3. Re-running `setup.sh` while Pi-hole is off must leave it off: still masked, fallback enabled (Task 2 test).
4. An image pull failure on a fresh VM must leave the fallback running, with `setup.sh` exiting 1 (Task 2 test).
5. Pi-hole listening on `0.0.0.0` or `::` instead of `10.66.66.1` must show as unexpected ports in `health --deep` (Task 5 on-VM step).

---

### Task 1: Pre-flight on the VM (read-only)

**Done 2026-11-29.** Results, which decide the branches below:
- Oracle Linux 9.8, systemd 252. **Podman is not installed.** `ol9_appstream` offers podman 5.8.5, which supports `Notify=healthy`, so `setup.sh` installs it. Use the `Notify=healthy` + `AutoUpdate=registry` branch.
- Image healthcheck (`pi-hole/docker-pi-hole` `src/Dockerfile`, release 2026.11.0): `dig -p $(pihole-FTL --config dns.port) +short +norecurse +retry=0 @127.0.0.1 pi.hole`. Live finding: podman ignores the image's HEALTHCHECK (OCI format), so `pihole.container` sets `HealthCmd=dig +short +norecurse +retry=0 @10.66.66.1 pi.hole` itself (fix 42fbb2c). BIND mode with `interface=wg0` also binds `lo`, and Task 8 Step 2 confirms it.
- `dig` is already on the VM. Nothing listens on 53 or 80. The loopback-only listeners are 323/udp (chronyd), 4330 and 44321/tcp (pcp).
- 4.6 GB of memory available, 19 GB of disk free.

The original steps follow, for a rebuild or a re-check.

- [ ] **Step 1:** Run `bash scripts/ops.sh ssh -- 'podman --version; systemctl --version | head -1; man podman-systemd.unit 2>/dev/null | grep -c "Notify=healthy"; command -v skopeo; sudo ss -Htuln; free -m'`.
- [ ] **Step 2:** Read the image's healthcheck without pulling it: on the VM, `skopeo inspect --config docker://docker.io/pihole/pihole:latest | jq .config.Healthcheck`. Without skopeo, read `HEALTHCHECK` in the image's Dockerfile on GitHub (`pi-hole/docker-pi-hole`).
- [ ] **Step 3:** Record in the PR description:
  - **Podman version and whether `Notify=healthy` is supported.** If yes, Task 3 uses `Notify=healthy` with `AutoUpdate=registry`. If no, Task 3 pins the newest `YYYY.MM.N` tag, drops `AutoUpdate=` and the timer, and `on` checks with `dig` after start instead.
  - **The healthcheck's target address.** If it is `127.0.0.1`, no `HealthCmd=` override is needed, because BIND mode also binds loopback. Otherwise override it with `HealthCmd=dig +short +norecurse +retry=0 @10.66.66.1 pi.hole || exit 1`.
  - **Whether anything already listens on port 53 or 80.** If it does, stop and report.

### Task 2: `pihole-ctl` and `setup.sh` with a stub test

**Files:**
- Create: `infra/vpn/pihole/pihole-ctl.sh` (installed as `/usr/local/sbin/pihole-ctl`, 0755)
- Create: `infra/vpn/pihole/setup.sh` (run as root: `setup.sh <source-dir>`)
- Test: `infra/vpn/pihole/test.sh`

**Interfaces:**
- Produces: `pihole-ctl on|off|status|check|fallback-up|fallback-down`.
  - `on` and `off` exit 0 or 1 and print one line saying what happened.
  - `check` prints lines in the form `OK|WARN|FAIL <message>`, and exits 1 if any line is FAIL.
  - `status` prints `mode: pihole|fallback|both|none` and `image: <created date>` (from `podman image inspect --format '{{.Created}}' docker.io/pihole/pihole:latest`, or `image: none`), followed by the `check` lines.
  - `fallback-up` and `fallback-down` are idempotent; the unit file calls them.
  - Constants at the top: `TUNNEL=10.66.66.1`, `UPSTREAM=1.1.1.1`, `TEST_DOMAIN=example.com`, `AD_DOMAIN=ad.doubleclick.net`, and the two rule strings from Global Constraints. All `firewall-cmd` calls use `--zone=wg` and no `--permanent`.
- Produces: `setup.sh <src>`, idempotent. It honours `PIHOLE_ROOT` (default empty) as a prefix on every destination path, for the test. Exit codes: 0 means Pi-hole is on or was left off by a mask; 1 means fallback is running and Pi-hole failed.

Behaviour:
- **`on`:**
  1. `systemctl unmask pihole.service`
  2. `systemctl reset-failed pihole.service`, ignoring its exit code
  3. `systemctl disable dns-fallback.service`
  4. `systemctl start pihole.service`, then `dig +short +time=2 +tries=1 @$TUNNEL $TEST_DOMAIN` must be non-empty.
  5. If either step 4 check fails, run `systemctl enable --now dns-fallback.service` and exit 1.
- **`off`:** `systemctl mask pihole.service`, then `systemctl enable --now dns-fallback.service`. Then both rules must answer `--query-rich-rule`, else exit 1.
- **`check`:**
  - Both units active, or neither: FAIL. Neither reads "VPN devices have no DNS".
  - Pi-hole active:
    - `dig @$TUNNEL $TEST_DOMAIN` returns an answer: OK; no answer: FAIL.
    - `dig @$TUNNEL $AD_DOMAIN` returns `0.0.0.0`: OK; anything else: WARN.
  - Fallback active:
    - Each rule present: OK; missing: FAIL "forward rules missing (firewalld reloaded?): run ops.sh pihole off".
    - `dig @$UPSTREAM $TEST_DOMAIN` returns an answer: OK; no answer: FAIL.
    - Always add WARN "Pi-hole is off; DNS forwarded to 1.1.1.1 (ops.sh pihole on)".
- **`setup.sh`, in order:**
  1. Install `pihole-ctl.sh` to `/usr/local/sbin/pihole-ctl`, `pihole.container` to `/etc/containers/systemd/`, and `dns-fallback.service` to `/etc/systemd/system/`. Make `/var/lib/pihole/etc` (0755).
  2. `systemctl daemon-reload`.
  3. Note whether `dns-fallback.service` is active. Add the permanent zone `wg` rich rules accepting `service name=dns` and `service name=http` from `10.66.66.0/24`, each only if missing, then run `firewall-cmd --reload`. If the fallback was active before the reload, run `systemctl restart dns-fallback.service`.
  4. `systemctl enable --now dns-fallback.service`.
  5. If `/root/pihole-admin-password` is missing, write `openssl rand -base64 24` to it (umask 077). Create the Podman secret `pihole_webpassword` from it if absent.
  6. `dnf install -y podman bind-utils`. Podman is not on the VM yet (Task 1). On failure, warn and exit 1, as in step 8.
  7. `systemctl enable --now podman-auto-update.timer`.

  Step 5's `podman secret` needs Podman, so it runs after step 6: write the password file in step 5 and create the secret right after the install.
  8. `podman pull docker.io/pihole/pihole:latest`. On failure, print `WARNING: Pi-hole image pull failed; DNS is forwarded to 1.1.1.1` to stderr and exit 1.
  9. `restorecon -R` on the installed paths.
  10. If `systemctl is-enabled pihole.service` prints `masked`, print "Pi-hole is off (masked); left off" and exit 0. Otherwise `exec "$PIHOLE_ROOT/usr/local/sbin/pihole-ctl" on`.

`test.sh` copies the real `infra/vpn/pihole/` directory as the setup source. Task 2 therefore creates `pihole.container` and `dns-fallback.service` as one-line placeholder comments, and Task 3 fills them in.

The test puts stubs for `systemctl`, `firewall-cmd`, `dig`, `podman`, `dnf`, `openssl`, `restorecon` and `install` on `PATH`. They keep state in a temp directory:
- `systemctl`: units active, enabled and masked. Starting one of `pihole` or `dns-fallback` stops the other. Starting a masked unit fails. A `pihole-broken` flag file makes starting `pihole` fail.
- `firewall-cmd`: runtime and permanent rule sets. `--reload` clears the runtime set.
- `dig`: answers from files.

It follows `infra/vpn/scripts/test-make-ca.sh`'s style (`fail()`, temp dir, `trap`).

- [ ] **Step 1: Write `test.sh` with these cases:**
  - `test_off_then_check`: after `off`, the mode is `fallback`, both rules are present, `check` exits 0 and prints the "Pi-hole is off" WARN.
  - `test_reload_drops_rules`: after `off`, then `firewall-cmd --reload`, `check` exits 1 with a FAIL line containing `forward rules missing`.
  - `test_on_failure_reverts`: with the `pihole-broken` flag, `on` exits 1, the mode is `fallback`, and `dns-fallback` is enabled.
  - `test_on_success`: `on` exits 0, the mode is `pihole`, `dns-fallback` is disabled and `pihole` is unmasked.
  - `test_neither_fails`: with both units inactive, `check` prints a FAIL containing `no DNS`.
  - `test_setup_pull_fails`: with `podman pull` failing, `setup.sh` exits 1 and `dns-fallback` is active and enabled.
  - `test_setup_keeps_off`: after `off`, running `setup.sh` again exits 0, `pihole` is still masked and `dns-fallback` is active.
  - `test_setup_restores_rules_after_reload`: with fallback active before setup, the rules are present after `setup.sh`.
  - `test_setup_idempotent`: running `setup.sh` twice leaves exactly one copy of each permanent accept rule.
- [ ] **Step 2:** Run `bash infra/vpn/pihole/test.sh`. Expected: FAIL (the scripts do not exist).
- [ ] **Step 3:** Implement `pihole-ctl.sh` and `setup.sh` as specified above, plus the two placeholder unit files. Use `set -euo pipefail`, except that `check`'s probes run without `-e`, so one failing probe does not stop the others.
- [ ] **Step 4:** Run `bash infra/vpn/pihole/test.sh`. Expected: every case passes, exit 0.
- [ ] **Step 5:** Commit `feat(vpn): pihole-ctl and setup script for Pi-hole with a DNS fallback (#639)`.

### Task 3: Unit files

**Files:**
- Create: `infra/vpn/pihole/pihole.container`
- Create: `infra/vpn/pihole/dns-fallback.service`

**Interfaces:** Consumes `pihole-ctl fallback-up|fallback-down` (Task 2). Produces `pihole.service` (generated) and `dns-fallback.service`.

- [ ] **Step 1: `pihole.container`:**
  - `[Unit]`: `Description=Pi-hole DNS for VPN clients`, `After=wg-quick@wg0.service firewalld.service`, `BindsTo=wg-quick@wg0.service`, `OnFailure=dns-fallback.service`, `StartLimitIntervalSec=600`, `StartLimitBurst=3`.
  - `[Container]`:
    - `Image=docker.io/pihole/pihole:latest` (or the pinned tag from Task 1), `ContainerName=pihole`, `Network=host`
    - `AutoUpdate=registry` and `Notify=healthy`, plus `HealthInterval=10s` (all three only in the `Notify=healthy` branch)
    - `HealthCmd=` only if Task 1 said so
    - `Volume=/var/lib/pihole/etc:/etc/pihole:Z`
    - `Secret=pihole_webpassword,type=env,target=FTLCONF_webserver_api_password`
    - `Environment=` for each of:
      - `TZ=UTC`
      - `FTLCONF_dns_upstreams=1.1.1.1;1.0.0.1`
      - `FTLCONF_dns_listeningMode=BIND`
      - `FTLCONF_dns_interface=wg0`
      - `FTLCONF_webserver_port=10.66.66.1:80,127.0.0.1:80`
      - `FTLCONF_ntp_ipv4_active=false`
      - `FTLCONF_ntp_ipv6_active=false`
      - `FTLCONF_ntp_sync_active=false`
      - `FTLCONF_dhcp_active=false`
      - `FTLCONF_database_maxDBdays=1`
  - `[Service]`: `Restart=always`, `RestartSec=5`, `TimeoutStartSec=120`.
  - `[Install]`: `WantedBy=multi-user.target`.
- [ ] **Step 2: `dns-fallback.service`:**
  - `[Unit]`: `Description=Forward VPN DNS to 1.1.1.1 while Pi-hole is off`, `After=firewalld.service`, `Requires=firewalld.service`, `PartOf=firewalld.service`, `Conflicts=pihole.service`.
  - `[Service]`: `Type=oneshot`, `RemainAfterExit=yes`, `ExecStart=/usr/local/sbin/pihole-ctl fallback-up`, `ExecStop=/usr/local/sbin/pihole-ctl fallback-down`.
  - `[Install]`: `WantedBy=multi-user.target`.
- [ ] **Step 3:** Run `bash infra/vpn/pihole/test.sh` again. Expected: PASS. Then check each value against Global Constraints by eye. systemd and quadlet parse these files only on the VM, in Task 8 Step 1, where a bad key shows in `journalctl -u pihole` or `systemctl status dns-fallback`.
- [ ] **Step 4:** Commit `feat(vpn): Pi-hole quadlet and dns-fallback unit (#639)`.

### Task 4: Cloud-init embeds the Pi-hole files

**Files:**
- Modify: `infra/vpn/locals.tf` (add `pihole_files` beside `agent_files`, and pass it to `templatefile`)
- Modify: `infra/vpn/cloud-init.yaml.tftpl` (a `write_files` loop, and the bootstrap step)

- [ ] **Step 1:** In `locals.tf`, add `pihole_files = { for f in ["pihole-ctl.sh", "setup.sh", "pihole.container", "dns-fallback.service"] : f => replace(file("${path.module}/pihole/${f}"), "\r\n", "\n") }` and pass `pihole_files = local.pihole_files`. Leave `test.sh` out.
- [ ] **Step 2:** In the template, add a loop that writes each file to `/opt/pihole-setup/${path}`, gz+b64, root:root, 0644, copying the `agent_files` loop. In `vpn-bootstrap.sh`, after step 9, add step 10: `bash /opt/pihole-setup/setup.sh /opt/pihole-setup || echo 'Pi-hole setup failed; DNS is forwarded to 1.1.1.1 (ops.sh pihole install)' >&2`. That keeps a Pi-hole failure from failing cloud-init.
- [ ] **Step 3:** Run `terraform -chdir=infra/vpn validate`. Expected: `Success!`
- [ ] **Step 4:** With sessions (`AWS_PROFILE=personal`, OCI), run `terraform -chdir=infra/vpn plan -var-file=terraform.tfvars`. Expected: `No changes`, because `metadata` is ignored, and no precondition error, meaning `user_data` fits.
- [ ] **Step 5:** Commit `feat(vpn): cloud-init installs Pi-hole on a rebuilt VM (#639)`.

### Task 5: `ops.sh pihole` and the health checks

**Files:**
- Modify: `scripts/ops.sh`
- Test: `scripts/test-ops.sh` (create)

**Interfaces:** Consumes `pihole-ctl status|on|off|check` and `setup.sh <src>` on the VM (Tasks 2 and 3).

- [ ] **Step 1: Write `scripts/test-ops.sh` with these cases.** They run with `--no-input` and need no sessions, because the argument and confirm checks run before `prepare_ssh`.
  - `ops.sh --no-input pihole` exits 2.
  - `ops.sh --no-input pihole bogus` exits 2, and stderr contains `pihole takes`.
  - `ops.sh --no-input pihole off` exits 2, and stderr contains `--yes`.
  - `ops.sh --no-input pihole on` exits 2, and stderr contains `--yes`.
  - `ops.sh help` contains `pihole status`, `pihole off`, `pihole on` and `pihole install`.
- [ ] **Step 2:** Run `bash scripts/test-ops.sh`. Expected: FAIL.
- [ ] **Step 3: Implement in `ops.sh`:**
  - **Refactor.** Move `health_vm`'s line-parsing loop into `render_checks()` (it reads `OK|WARN|FAIL msg` lines on stdin and calls `ok`, `warn`, `bad` or `info`), and use it in `health_vm`.
  - **`cmd_pihole SUB`:**
    - `status`: `ssh … 'sudo /usr/local/sbin/pihole-ctl status'`. Print the `mode:` line as `info` and pipe the rest through `render_checks`.
    - `off` and `on`: `confirm "Turn Pi-hole off …"` or `"… on …"` comes first, then `prepare_ssh` and `ssh … sudo pihole-ctl off|on`. Exit with its status.
    - `install`:
      1. Run `prepare_ssh`.
      2. `ssh` creates a staging directory `pihole-stage.$$`.
      3. `scp -F "$SSH_CFG"` copies `$VPN_DIR/pihole/{pihole-ctl.sh,setup.sh,pihole.container,dns-fallback.service}` into it.
      4. `ssh … "sudo bash $stage/setup.sh $stage; rc=\$?; rm -rf $stage; exit \$rc"`.
    - Anything else: `die 2 "pihole takes status, on, off or install"`.
  - **Dispatch, usage and menu.** Add dispatch `pihole) cmd_pihole "${pos[1]:-}" ;;` and the usage lines. In the menu, add VPN items 7–10 (Pi-hole status, off, on, install) and renumber SES to 11–15 and Setup to 16–17.
  - **`remote_checks`:**
    - In the ports filter, also exclude `udp/10.66.66.1:53`, `tcp/10.66.66.1:53` and `tcp/10.66.66.1:80`. Change the OK text to "listening on non-loopback addresses: only 22/tcp, 51820/udp, and 53, 80 on 10.66.66.1".
    - In the public-zone case, also FAIL on ` dns ` and ` http `.
    - Append: `if [ -x /usr/local/sbin/pihole-ctl ]; then sudo /usr/local/sbin/pihole-ctl check; else say WARN "Pi-hole not installed (ops.sh pihole install)"; fi`.
  - **`health_oci`**, after the Bastion checks, using `out public_ip`:
    - `tcp_open` on ports 53 and 80: open is `bad "public TCP <port> is open"`, closed is `ok`.
    - For UDP 53, use `dig +short +time=2 +tries=1 @IP example.com` if `dig` exists. Otherwise use `nslookup -timeout=2 -retry=1 example.com IP` if `nslookup` exists; an answer is any line after `Name:`. An answer is `bad "public UDP 53 answers: open resolver"`, otherwise `ok`. With neither tool, `info "skipped the off-VM UDP 53 probe (no dig or nslookup); the on-VM checks cover it"`.
- [ ] **Step 4:** Run `bash scripts/test-ops.sh && bash -n scripts/ops.sh`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(ops): ops.sh pihole status, on, off and install; health covers Pi-hole (#639)`.

### Task 6: Dashboard default DNS

**Files:**
- Modify: `web/lib/vpn/model.ts:58` (`DEFAULT_DESIRED.settings.dns`)
- Test: `web/lib/vpn/store.test.ts:179,181,187`, `web/lib/vpn/client-config.test.ts`

- [ ] **Step 1:** In `store.test.ts`, change the three expectations to `["10.66.66.1"]`. In `client-config.test.ts`, add `it("uses the tunnel DNS for split tunnels")`: `clientConfig` with `{ dns: ["10.66.66.1"], tunnel: "split", cidrs: ["10.0.0.0/8"] }` contains `DNS = 10.66.66.1` and `AllowedIPs = 10.0.0.0/8, 10.66.66.1/32`.
- [ ] **Step 2:** Run `cd web && npx vitest run lib/vpn`. Expected: the store tests FAIL (the new case passes already).
- [ ] **Step 3:** Set `dns: ["10.66.66.1"]` in `DEFAULT_DESIRED`.
- [ ] **Step 4:** Run `cd web && npm test && npx tsc --noEmit && npm run lint`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(vpn): default client DNS is Pi-hole at 10.66.66.1 (#639)`.

### Task 7: Runbook and changelog

**Files:**
- Modify: `docs/runbooks/vpn.md`, `CHANGELOG.md`

- [ ] **Step 1: Runbook.** Add a `## Pi-hole` section covering:
  - what it does, and that devices always use `10.66.66.1`
  - `ops.sh pihole status|off|on|install`, and that off survives reboots
  - the admin page at `http://10.66.66.1/admin` over the VPN, with the password read by `ops.sh ssh -- sudo cat /root/pihole-admin-password`
  - that a manual `firewall-cmd --reload` while off drops the forward, and `ops.sh pihole off` restores it
  - the three limits from the spec

  Also update the line "Client DNS must be a public resolver" to say clients use `10.66.66.1`, which is Pi-hole or the forward, and never `169.254.169.254`. Add `sudo pihole-ctl status` to "First check after any build".
- [ ] **Step 2: Changelog.** Add an `### Added` entry under `[Unreleased]`: Pi-hole on the VPN VM, `ops.sh pihole`, the new default DNS (#639).
- [ ] **Step 3:** Commit `docs(vpn): Pi-hole runbook and changelog (#639)`.

### Task 8: Install on the running VM and verify (before opening the PR)

Read-write on the VM. Run from the branch's working tree.

- [ ] **Step 1:** Run `bash scripts/ops.sh pihole install`. Expected: exit 0, ending with Pi-hole on.
- [ ] **Step 2:** Run `bash scripts/ops.sh health --deep`. Expected: no FAIL, a "Pi-hole answers" OK, an ad-domain OK, and the port check OK.
  - If the ad domain shows WARN, run `ops.sh ssh -- sudo podman exec pihole pihole -q ad.doubleclick.net`, pick a listed domain, and update `AD_DOMAIN`.
  - If the port check lists 53 or 80 on `0.0.0.0` or `::`, fix the `FTLCONF_*` values.
- [ ] **Step 3:** Run `ops.sh ssh -- sudo ausearch -m avc -ts recent`. Expected: no denials.
- [ ] **Step 4 (spec's verify-once items):**
  1. Run `ops.sh pihole off --yes`. Then `ops.sh ssh -- 'systemctl is-enabled pihole; systemctl is-active dns-fallback'` must print `masked` and `active`.
  2. Run `ops.sh ssh -- sudo systemctl restart firewalld`, then `ops.sh pihole status`. The rules must be present (`PartOf=` worked).
  3. Run `ops.sh ssh -- sudo reboot`. After it comes back, `ops.sh pihole status` must still show `mode: fallback`.
  4. Run `ops.sh pihole on --yes`. It must end with `mode: pihole`.
- [ ] **Step 5 (crash fallback):** Run `ops.sh ssh -- 'for i in 1 2 3 4; do sudo podman kill pihole; sleep 8; done; systemctl is-active dns-fallback'`. Expected: `active`. Then run `ops.sh pihole on --yes`.
- [ ] **Step 6 (Review Focus 5):** Run `ops.sh ssh -- 'sudo timeout 60 python3 -m http.server --bind 0.0.0.0 8081 >/dev/null 2>&1 &'`, then `ops.sh health --deep` within 60s. Expected: WARN `unexpected listening ports: 8081/tcp`.
- [ ] **Step 7 (from a VPN device):** Run `nslookup example.com 10.66.66.1`, which must answer, and `nslookup ad.doubleclick.net 10.66.66.1`, which must return `0.0.0.0`. Then `ops.sh pihole off --yes`, and `nslookup ad.doubleclick.net 10.66.66.1` must return a real address, which proves the forward end to end. Then `ops.sh pihole on --yes`.
- [ ] **Step 8:** Note the results in the PR description, then push and open the PR into `dev` with `Closes #639`. Follow the `merging-a-pr` skill to merge. `infra/vpn` is not planned by CI, so the Task 4 local plan output goes in the PR description.

### Task 9: Production cutover (owner, after Task 8)

The dashboard's settings form already exists in production, so this does not wait for the promotion.

- [ ] **Step 1:** At https://ashutosh-pandey.com/tools/vpn, set DNS servers to `10.66.66.1` and save.
- [ ] **Step 2:** Re-issue the existing device, import the new config, and repeat Task 8 Step 7's first two lookups without an explicit server (`nslookup ad.doubleclick.net`). Expected: `0.0.0.0`.
