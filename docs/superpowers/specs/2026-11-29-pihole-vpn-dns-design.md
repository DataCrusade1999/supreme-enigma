# Pi-hole on the VPN VM — design

Issue: #639 (epic #591). Written 2026-11-29.

## Intent

Devices on the VPN see every ad, because their DNS is a public resolver. Pi-hole on the VPN VM, answering at the tunnel address `10.66.66.1`, blocks ads and trackers for every app on a connected device with nothing installed on the device.

The owner turns Pi-hole off when a site misbehaves under blocking. Turning it off must leave the VPN fully working, with plain unfiltered DNS, and it must be one `scripts/ops.sh` command. Turning it back on is another.

## Goals

- Devices on the VPN resolve through Pi-hole at `10.66.66.1`, and known ad domains are blocked.
- `ops.sh pihole off` takes Pi-hole down and DNS on `10.66.66.1` keeps working, forwarded to Cloudflare. `ops.sh pihole on` brings blocking back. `ops.sh pihole status` says which mode is active.
- Device configs never change between modes. A device keeps `DNS = 10.66.66.1` whether Pi-hole is on or off.
- If Pi-hole crashes and systemd gives up restarting it, DNS falls back to the forward by itself.
- DNS and the Pi-hole admin page are reachable only from VPN clients on `wg0`.
- `ops.sh health --deep` reports the mode and fails when neither Pi-hole nor the forward is answering.
- A rebuilt VM comes up with Pi-hole from cloud-init, and the running VM gets the same setup from one `ops.sh` command.

## Non-goals

- A timed `off` (`off 30m`). Off stays off until `on`, across reboots.
- Per-domain allowlisting from `ops.sh`. The admin page does it.
- Blocking for devices off the VPN.
- IPv6 DNS. The tunnel is IPv4 inside; the server drops IPv6.
- DNS-over-HTTPS or DNS-over-TLS to devices.

## Anti-goals

- Any cost. No new Oracle resources, no new AWS resources, no paid image or blocklist. The VM is the existing Always Free A1 (1 OCPU, 6 GB); Pi-hole needs about 150 MB.
- An open resolver. Port 53 and the admin page must never be reachable from the internet. The firewalld `public` zone and the OCI security list stay as they are.
- Two DNS servers in device configs (`10.66.66.1, 1.1.1.1`) as the fallback. Most operating systems query both, so ads leak while Pi-hole is up.
- Fallback by editing the dashboard's DNS setting. That bumps `settingsVersion` and every device has to be re-issued.

## Constraints

- Oracle Linux 9 on aarch64. It ships Podman and quadlet; Docker is not installed and is not added.
- The instance ignores `metadata` changes (`ignore_changes = [metadata, ...]` in `infra/vpn/instance.tf`). A cloud-init edit reaches only a rebuilt VM, so the running VM needs the same setup applied by hand. `user_data` must stay under OCI's 32,000-byte limit (a `precondition` checks it).
- The firewall model in `cloud-init.yaml.tftpl` stays: zone `wg` holds `wg0` with no intra-zone forwarding; policy `wg-out` (`wg` → `public`, target ACCEPT) rejects `169.254.0.0/16` and `10.0.0.0/16`; `public` masquerades.
- The VM's own lookups use OCI's resolver at `169.254.169.254` through `/etc/resolv.conf`. That is host traffic and `wg-out` does not apply to it. It stays unchanged.
- `ops.sh` conventions: subcommands with a menu entry, `--yes` for changes without a terminal, `--no-input` never prompts, exit 2 on bad input, on-VM work over `prepare_ssh` and `ssh -F "$SSH_CFG" looper-vpn`, and checks reported as `OK`/`WARN`/`FAIL` lines.

## Approaches

Three were considered.

- **A. Stop the container; firewalld forwards `10.66.66.1:53` to `1.1.1.1` while it is down. (Chosen.)** Device configs never change, and the same mechanism covers a crashed Pi-hole. The cost is a small systemd unit and two firewalld rules.
- **B. Pi-hole's own pause (`pihole disable 10m`).** Least code, with a built-in timer, but Pi-hole keeps running, so a broken or stopped Pi-hole still takes DNS down for every device. It does not meet "take Pi-hole down".
- **C. A, plus `ops.sh pihole allow <domain>`.** The per-site fix, but beyond what was asked. The admin page can allow a domain already.

The owner picked A. Leaving out a timed `off` is the author's call: the owner did not ask for one.

## Design

### Pi-hole

- Official image `docker.io/pihole/pihole:latest` (Pi-hole v6, multi-arch), run by rootful Podman as a quadlet: `/etc/containers/systemd/pihole.container`, which generates `pihole.service`.
- `Network=host`. Pi-hole listens only on `10.66.66.1`: DNS bound to `wg0`, the web server on `10.66.66.1:80` only, HTTPS off, the NTP server and DHCP off. On host networking firewalld's `wg` zone filters it like any host service, and netavark adds no rules of its own.
- Ordered after and bound to `wg-quick@wg0.service`, so it starts after `wg0` exists and restarts if `wg0` is recreated.
- Upstreams `1.1.1.1` and `1.0.0.1`. Pi-hole's lookups are host traffic and leave through `public`.
- Default blocklist (the one Pi-hole ships with).
- Query log kept for 1 day, so the admin page can show what was blocked when a site misbehaves. Nothing older is kept.
- Admin password: random, generated on the VM at install, stored root-only, never in the repo, cloud-init or Terraform. Read with `ops.sh ssh -- sudo cat <file>`.
- Configuration and gravity database in a host directory, so an image update keeps them.
- `AutoUpdate=registry` and `podman-auto-update.timer` enabled, so a new image is pulled and the container restarted. `Notify=healthy`, so the unit counts as started only once a health check passes. It uses an explicit `HealthCmd=dig +short +norecurse +retry=0 @10.66.66.1 pi.hole`, because podman drops the HEALTHCHECK from this OCI-format image and `Notify=healthy` needs one. `HealthOnFailure=kill` with `HealthStartPeriod=60s` restarts a wedged FTL, so a hang ends in the forward after the start limit. Podman's auto-update rollback and `OnFailure=` then see a release that starts but does not answer DNS. If the VM's Podman is too old for `Notify=healthy`, pin a tag and drop auto-update instead. Of the two risks, a broken release that systemd calls healthy is the worse one. (Builder call, after review.)
- `Restart=always`, `RestartSec=5`, `TimeoutStartSec=120`, `StartLimitBurst=3`, `StartLimitIntervalSec=600`. The interval must be longer than burst × (timeout + `RestartSec`). Otherwise a start that hangs waiting for the healthcheck never reaches the start limit, Pi-hole retries forever, and the fallback never starts. When the unit fails for good, `OnFailure=dns-fallback.service` turns on the forward. (Builder call; the exact values may change, the inequality may not.)
- The image's healthcheck must query an address Pi-hole listens on. Check it with `podman inspect`. If it queries loopback while Pi-hole listens only on `10.66.66.1`, override it with `HealthCmd=`, or the unit never becomes ready.

### Fallback: `dns-fallback.service`

- A oneshot unit with `RemainAfterExit=yes`, ordered after `firewalld.service`. Its start adds two **runtime** firewalld rich rules in zone `wg`: destination `10.66.66.1`, port 53, UDP and TCP, forwarded to `1.1.1.1:53`. Its stop removes them.
- `Conflicts=pihole.service`, in both directions. Starting one stops the other, so both are never active.
- The forwarded queries go `wg` → `public` under `wg-out` (ACCEPT; `1.1.1.1` is outside both reject ranges) and are masqueraded. Answers return through connection tracking.
- The rules are runtime-only. Device configs always say `DNS = 10.66.66.1`, so losing them while Pi-hole is off cuts DNS for every device. Three guards, all builder calls:
  - `PartOf=firewalld.service`, so a firewalld restart (dnf-automatic can restart it) runs the unit again.
  - Anything in this repo that runs `firewall-cmd --reload` (the setup script) restarts `dns-fallback.service` afterwards if it was active.
  - `health --deep` checks the rules themselves, not only the unit. A manual `firewall-cmd --reload` is still a risk, and the runbook says so.
- Adding a rule is idempotent, so running the unit again is safe.

### Persistence across reboots

Off stays off. Quadlet-generated units cannot be `systemctl disable`d, so:

- **off:** `systemctl mask pihole.service`, stop it, `systemctl enable --now dns-fallback.service`.
- **on:** `systemctl unmask pihole.service`, `systemctl disable dns-fallback.service`, start `pihole.service` (which stops the fallback through `Conflicts=`).

At boot whichever side is enabled starts. The weekly `needs-restart` reboot does not change the mode.

- `on` and `install` run `systemctl reset-failed pihole.service` first, so a unit that hit its start limit can start again.
- Two behaviours are verified once on the VM before anything relies on them: masking overrides the quadlet's generated unit, and `dns-fallback.service` starts while `pihole.service` is masked despite `Conflicts=`. If either fails, the fallback drops `Conflicts=` and stops Pi-hole in `ExecStartPre=` instead.
- If `wg-quick@wg0` stops, Pi-hole stops with it (inactive, not failed, so no fallback). `health --deep` then reports neither mode active, which is correct: the VPN is down.

### Firewall

- Zone `wg`: rich rules accepting DNS (53/udp, 53/tcp) and HTTP (80/tcp) from `10.66.66.0/24` only, the same shape as the existing SSH rule.
- Zone `public` and the OCI security list unchanged.

### `ops.sh`

New commands, each also a menu entry under "VPN VM":

- `pihole status`: which mode is active (Pi-hole, fallback, or neither), whether DNS answers, and the image's age.
- `pihole off`: confirm (or `--yes`), switch to the fallback, then check the forward rules are present. Exit 1 if they are not.
- `pihole on`: confirm (or `--yes`), switch back, then wait for Pi-hole to answer a lookup on `10.66.66.1`. If it does not within a short timeout, switch back to the fallback (starting `pihole.service` stopped it), so DNS keeps working, and exit 1.
- `pihole install`: copy the Pi-hole files to the running VM and run the setup script there. Idempotent. Used once now, and again after editing the files. Rebuilt VMs get the same files from cloud-init.

### One source for the setup

The quadlet, `dns-fallback.service` and an idempotent setup script live under `infra/vpn/pihole/`. `locals.tf` embeds them into `user_data` the way it embeds `agent_files` (LF line endings), cloud-init writes them and the bootstrap script runs the setup script after firewalld is configured. `ops.sh pihole install` copies the same files to the running VM. The running VM and a rebuilt one get the same bytes.

The setup script runs after bootstrap step 9, so `wg0` is up. In order, it:

1. Installs `bind-utils`, for the `dig` the checks use.
2. Writes the admin password if it is missing.
3. Enables and starts `dns-fallback.service`, so DNS works before Pi-hole exists and before anything below can fail.
4. Adds the `wg` zone rules and reloads firewalld, then restarts the fallback to put back the runtime rules the reload dropped. It does the restart even when the reload fails.
5. Pulls the image and starts Pi-hole, which stops the fallback through `Conflicts=`, unless Pi-hole is masked. A masked Pi-hole means an `off` survives a reinstall.

A failed pull or start is not fatal. The script prints a loud warning and leaves the fallback running, so a Docker Hub rate limit or a bad release never stops cloud-init or leaves devices without DNS. `ops.sh pihole install` exits 1 in that case. (Builder call.)

### `ops.sh health --deep`

Added to `remote_checks`:

- Mode: exactly one of `pihole.service` and `dns-fallback.service` active. Both or neither is `FAIL`.
- Pi-hole mode: `dig @10.66.66.1` resolves a normal domain, and a known ad domain comes back blocked (`0.0.0.0`). A failed lookup is `FAIL`; an ad domain that resolves is `WARN`.
- Fallback mode: both forward rules present in the runtime config, and `dig @1.1.1.1` answers from the host. The host's own query to `10.66.66.1` would not pass through the forward rule (local traffic skips the prerouting DNAT), so the check tests the parts, not the path. Mode is reported as `WARN` ("Pi-hole off, DNS forwarded"), so a forgotten `off` shows up.
- Listening-ports check: `10.66.66.1:53` (udp, tcp) and `10.66.66.1:80` (tcp) are expected. The same ports on any other address, `0.0.0.0` included, are unexpected.
- Zone `public` exposes no `dns` or `http` service.

Off the VM, `health` checks that TCP 53 and 80 on the public IP are closed, using the existing `tcp_open`. UDP 53, the open-resolver risk, is checked with `dig +time=2 +tries=1 @<public_ip>` when the owner's machine has `dig`, and must time out. Without `dig`, the on-VM listener and `public` zone checks cover UDP 53, and the output says the off-VM UDP probe was skipped.

### Dashboard

- `DEFAULT_DESIRED.settings.dns` becomes `["10.66.66.1"]`, so a fresh table starts there. Split-tunnel configs already add each DNS server as a `/32` to `AllowedIPs`, so `10.66.66.1/32` follows with no code change.
- Dev and stage tables have no VM behind them. Their defaults change with the code and nothing else is needed.

### Production cutover, in order

1. Run `ops.sh pihole install` on the running VM, then `health --deep`.
2. From a device on the VPN with its current config, run `dig @10.66.66.1` against a normal domain and an ad domain. A full tunnel already routes `10.66.66.1`.
3. Run `ops.sh pihole off`, repeat the lookup from the device to prove the forward end to end, then run `ops.sh pihole on`. The host cannot test the forward path itself.
4. Change production's DNS setting to `10.66.66.1` in the dashboard and re-issue the existing device.

Steps 1 to 4 are owner actions after the code is in production. They are not part of the PR. (Builder call.)

### Docs

`docs/runbooks/vpn.md` gets a Pi-hole section: what it does, `ops.sh pihole on|off|status|install`, where the admin password is, the admin page at `http://10.66.66.1/admin` over the VPN, and the limits:

- Works only while connected to the VPN.
- Cannot block ads served from the content's own domain (YouTube, most in-app ads).
- A browser's secure DNS or iCloud Private Relay bypasses it; turn them off on VPN devices.

The runbook line saying client DNS must be a public resolver is updated, and the "First check after any build" list gains the Pi-hole checks.

## Left to the builder

- Exact Pi-hole v6 `FTLCONF_*` names for listening mode, interface, web port, NTP, query-log retention and upstreams. Check them against the v6 docs, and check with `ss` that nothing else listens.
- Whether the admin password goes in through a Podman secret or an environment file. Either way it is root-only and not in the image or the repo.
- The ad domain and the normal domain used by the checks.
- The timeout in `pihole on`.
- How `ops.sh pihole install` stages and copies files (`deploy-agent.sh` is the model) and whether it goes over the VPN or the Bastion (`--via` already decides).
- SELinux labels on the Pi-hole data directory (`:Z` on the volume, or `restorecon`), checked with `ausearch -m avc`.
- Whether the image comes from Docker Hub or an official `ghcr.io` mirror, if Pi-hole publishes one.
- `user_data` headroom: measure it against the 32,000-byte limit, and gzip the new files the way `agent_files` is gzipped.
- The listening-ports allowlist: start from `10.66.66.1:53` and `:80`, and set it from what `ss` shows after the first run (FTL may open loopback listeners, which the check already ignores).
- Tests: the VM side is verified on the VM by `health --deep`. The dashboard default change updates the existing Vitest expectations.
