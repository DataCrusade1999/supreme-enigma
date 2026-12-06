# Pi-hole over Private DNS, DNS dashboard and down alerts — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pi-hole for the owner's Android phone with or without the VPN, through DNS over TLS at a secret hostname, with Unbound (and Quad9 over TLS as a backup) behind it, an owner-only `/tools/dns` dashboard, and email alarms.

**Architecture:** On the Oracle VM, dnsdist terminates DoT on 853 and forwards to Pi-hole, which forwards to dnsdist's loopback upstream (Unbound first, Quad9 over TLS second). A root-run collector writes a JSON snapshot every 5 minutes; the existing agent ships it to DynamoDB as `pk = "dns"`. A probe Lambda in production tests DoT end to end and drives three CloudWatch alarms on the existing budget-alerts topic. The web app reads the `dns` and `server` items for `/tools/dns`.

**Tech Stack:** dnsdist ≥ 1.8 and Unbound on Oracle Linux 9 aarch64, lego (DNS-01 via deSEC), firewalld, systemd; Python 3 (agent, collector, probe, stdlib only in the probe); Terraform (`oracle/oci`, `vercel/vercel`, `hashicorp/aws`, `hashicorp/archive`); Next.js 16, React 19, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-06-pihole-encrypted-dns-dashboard-design.md` (issue #655). It builds on `docs/superpowers/specs/2026-11-29-pihole-vpn-dns-design.md`.

## Global Constraints

- Cost is zero: no paid Oracle shape or service, AWS only inside always-free (Lambda, EventBridge rules, CloudWatch ≤ 10 custom metrics and ≤ 10 alarms per account, SNS email), no paid certificate or DNS.
- Port 53, the Pi-hole admin page (80) and SSH stay closed to the internet. The only new public listener is TCP 853.
- dnsdist serves port 853 only for SNI equal to `<label>.dns.ashutosh-pandey.com`, where `<label>` is ≥ 16 characters of `[a-z0-9]`, generated on the VM and root-only.
- TLS 1.3 only on 853. The certificate is Let's Encrypt ECDSA for `*.dns.ashutosh-pandey.com`, issued by DNS-01 through a CNAME to a deSEC zone.
- Quad9 is `dns.quad9.net` at `9.9.9.9:853` and `149.112.112.112:853`, certificate validated, used only while Unbound does not answer. Cloudflare is used nowhere.
- Unbound listens on `127.0.0.1:5335` only, recursive, DNSSEC validation, QNAME minimisation, prefetch, serve-expired, no query logging, IPv6 off.
- Pi-hole's query log stays 1 day (`FTLCONF_database_maxDBdays=1`). Only totals and the top 10 blocked domains leave the VM: never allowed domains, never client addresses.
- Never in git, Terraform state, cloud-init or CI: the label, the deSEC token, the TLS key, the dnsdist API key, the Pi-hole password.
- Every number in the `dns` item is an integer (DynamoDB via boto3 rejects floats). The item stays under 20 KB.
- Manual AWS calls name `--profile` and `--region us-east-1`; read-only calls use `personal-ro`.
- `ops.sh` conventions: subcommand plus menu entry, `--yes`, `--no-input`, exit 2 on bad input, every argument and confirm check before `prepare_ssh`, `OK|WARN|FAIL` lines.
- Files shipped to the VM have LF line endings.
- Commits end with `Signed-off-by: Ashutosh Pandey <ashutosh.pandeyhlr007@gmail.com>`. Each PR adds a `CHANGELOG.md` line under `## [Unreleased]`.

## Review Focus

1. **Phone with the VPN on (full tunnel) and Private DNS on.** Its DoT connection to the VM's public IP arrives on `wg0`; the `wg` zone redirect must deliver it to dnsdist. Expect lookups and blocking to keep working. Pinned by `test.sh` asserting the redirect rule for the given IP (Task 2), a `dns-ctl check` line (Task 1), and the phone check in Task 16.
2. **Pi-hole off or failed.** Private DNS falls through to Unbound unfiltered; VPN devices get the DNAT to `:5300`. Expect DNS to keep working for both, without Cloudflare. Pinned by `pihole/test.sh` rule strings (Task 3) and the phone check in Task 16.
3. **Unbound dead.** dnsdist moves to Quad9; Pi-hole's health check still passes; the item says `upstream: "quad9"`; the probe reports `"on the Quad9 backup"` and `Healthy = 0`. Pinned by `active_upstream` tests (Task 6), probe tests (Task 10), and the stop-Unbound check in Task 16.
4. **Stale or missing `dns` item.** Expect the dashboard to say the data is old instead of showing it as current, the probe to report `"no hostname"` when there is none, and no backup or ad-block verdict from stale data. Pinned by `dnsStatus` tests (Task 12), the dashboard test (Task 14) and probe tests (Task 10).
5. **dnsdist restarts reset its counters.** Expect 24 h totals not to go negative or double-count. Pinned by `counter_deltas` tests (Task 6).

---

## Part A — VM DNS stack (PR 1, `Part of #655`)

### Task 1: `dns-ctl` (label, rotate, status, check)

**Files:**
- Create: `infra/vpn/dns/dns-ctl.sh` (installed as `/usr/local/sbin/dns-ctl`)
- Create: `infra/vpn/dns/test.sh` (stubs, same pattern as `infra/vpn/pihole/test.sh`)

**Interfaces:**
- Produces: `dns-ctl hostname` prints `<label>.dns.ashutosh-pandey.com`; `dns-ctl rotate` writes a new label, restarts dnsdist, runs `systemctl start dns-stats.service`, prints the new hostname; `dns-ctl status` and `dns-ctl check` print `OK|WARN|FAIL` lines (check exits 1 on any FAIL); `dns-ctl cert-installed` copies lego's certificate and key into `/etc/dnsdist/tls/` and restarts dnsdist; `dns-ctl set-public-ip <ip>` stores the IP in `/etc/dnsdist/public-ip` and replaces the `wg` zone redirect rule.
- `DNS_ROOT` (default empty) prefixes every path, for the test.
- Paths: label `/etc/dnsdist/label` (0640 root:dnsdist), TLS `/etc/dnsdist/tls/{cert,key}.pem` (0640 root:dnsdist), lego dir `/var/lib/lego`, public IP `/etc/dnsdist/public-ip`.
- Redirect rule (permanent and runtime, zone `wg`): `rule family="ipv4" destination address="<ip>" forward-port port="853" protocol="tcp" to-port="853"`.

- [ ] **Step 1: Write the failing tests in `test.sh`**

Cases, each a `fail "..."` assertion:
- `hostname` with no label file: `dns-ctl` creates one; the label matches `^[a-z0-9]{16,}$`; file mode is 640.
- `hostname` twice prints the same value.
- `rotate` changes the label, calls `systemctl restart dnsdist` and `systemctl start dns-stats.service` (stub records calls), prints `*.dns.ashutosh-pandey.com`.
- `set-public-ip 203.0.113.7` then `set-public-ip 203.0.113.8`: only the `.8` redirect rule is present afterwards (stub firewall-cmd keeps a rule list), permanent and runtime.
- `set-public-ip not-an-ip` exits 2 and changes nothing.
- `check` with the TLS certificate expiring in 10 days (stub `openssl x509 -checkend`) prints a `WARN` line naming the expiry; with dnsdist inactive prints `FAIL dnsdist: inactive`; with no redirect rule for the stored IP prints `FAIL`.

- [ ] **Step 2: Run, expect failure**

Run: `bash infra/vpn/dns/test.sh` (Git Bash). Expected: `FAIL:` on the first case (no `dns-ctl.sh`).

- [ ] **Step 3: Implement `dns-ctl.sh`**

`set -euo pipefail`, same helpers as `pihole-ctl.sh` (`unit_active`, `ask`). Label from `head -c 64 /dev/urandom | tr -dc 'a-z0-9' | head -c 20`, rejected and retried below 16 characters. `check` covers: dnsdist active, unbound active, plain lookups on loopback (`dig +short @127.0.0.1 -p 5300 example.com` answers; `dig +short @127.0.0.1 -p 5335 example.com` answers), TLS certificate present and `-checkend 1209600` (WARN under 14 days, FAIL expired), redirect rule present for `/etc/dnsdist/public-ip`, nothing but dnsdist on `:853` (`ss -Htln 'sport = :853'`).

- [ ] **Step 4: Run, expect pass**

Run: `bash infra/vpn/dns/test.sh`. Expected: `ok`.

- [ ] **Step 5: Commit** — `feat(vpn): dns-ctl for the Private DNS hostname and checks (#655)`

### Task 2: dnsdist, Unbound, lego and the setup script

**Files:**
- Create: `infra/vpn/dns/dnsdist.conf`, `infra/vpn/dns/unbound.conf`, `infra/vpn/dns/setup.sh`
- Create: `infra/vpn/dns/lego-renew.service`, `infra/vpn/dns/lego-renew.timer`, `infra/vpn/dns/dnsdist-override.conf`, `infra/vpn/dns/unbound-override.conf`
- Modify: `infra/vpn/dns/test.sh` (setup cases)

**Interfaces:**
- Consumes: `dns-ctl` (Task 1).
- Produces: `setup.sh <src-dir> <public-ip>`, run as root, idempotent; reads the deSEC token from stdin only when `/etc/lego/env` is missing. Exit 0 when dnsdist answers on 853 and 5300; exit 1 with a `WARNING:` line otherwise.
- dnsdist listeners: TLS `0.0.0.0:853` (cert/key from `/etc/dnsdist/tls/`, `minTLSVersion="tls1.3"`), plain `0.0.0.0:5300` (UDP and TCP). Webserver `127.0.0.1:8083`, API key read from `/etc/dnsdist/api-key` (0640 root:dnsdist, generated by setup).
- dnsdist servers (names are read by the collector): `pihole` `127.0.0.1:53` pool `public` order 1; `unbound` `127.0.0.1:5335` pools `public`,`upstream` order 2; `quad9-a`, `quad9-b` (Quad9 addresses above, `tls="openssl"`, `subjectName="dns.quad9.net"`, `validateCertificates=true`) pools `public`,`upstream` order 3. `firstAvailable` on both pools.
- dnsdist rules, in order: port 853 and SNI ≠ hostname → `incMetric("sni-refused")`, drop; port 853 and `MaxQPSIPRule(20, 32, 64, 40)` → `incMetric("rate-limited")`, drop; port 853 → `incMetric("dot-queries")`, record source, pool `public`; port 5300 → pool `upstream`; anything else → drop. Gauge `distinct-sources-24h`: a Lua table source → last-seen time, pruned every 600 s in `maintenance()`, never written to disk.
- The hostname is read from `/etc/dnsdist/label` at dnsdist start.

- [ ] **Step 1: Write the failing setup tests in `test.sh`**

With stubs for `dnf`, `systemctl`, `firewall-cmd`, `lego`, `curl`, `sha256sum`, `restorecon`, `dig`:
- First run with the token on stdin writes `/etc/lego/env` mode 600 containing `DESEC_TOKEN=`; a second run with empty stdin succeeds and leaves it unchanged.
- First run with no token and no `/etc/lego/env` exits 1 with `WARNING:` and installs nothing under `/etc/dnsdist`.
- The `public` zone gets `853/tcp` permanently; no `dns` or `http` service is added to `public`.
- `lego` is called with `--dns desec`, `--domains *.dns.ashutosh-pandey.com`, `--key-type ec256`, and `--path /var/lib/lego`, only when no certificate exists; `lego-renew.timer` is enabled.
- The lego binary's checksum is verified; a wrong checksum exits 1 before installing it.
- `dns-ctl set-public-ip` is called with the second argument.

- [ ] **Step 2: Run, expect failure** — `bash infra/vpn/dns/test.sh` fails on the first setup case.

- [ ] **Step 3: Write the configs**

`unbound.conf` is a drop-in for `/etc/unbound/conf.d/looper.conf`: `interface: 127.0.0.1`, `port: 5335`, `do-ip6: no`, `qname-minimisation: yes`, `prefetch: yes`, `serve-expired: yes`, `harden-dnssec-stripped: yes`, `log-queries: no`, `log-replies: no`, `verbosity: 0`, access control `127.0.0.0/8 allow` only. `unbound-override.conf` and `dnsdist-override.conf` are systemd drop-ins with `Restart=always`, `RestartSec=5`; dnsdist's also `After=network-online.target unbound.service`. `lego-renew.service` runs `lego --path /var/lib/lego --dns desec --domains '*.dns.ashutosh-pandey.com' --key-type ec256 renew --days 30 --renew-hook '/usr/local/sbin/dns-ctl cert-installed'` with `EnvironmentFile=/etc/lego/env`; the timer runs daily with `RandomizedDelaySec=1h` and `Persistent=true`.

- [ ] **Step 4: Implement `setup.sh`**

Order: install files; `dnf install -y oracle-epel-release-el9` then `dnf install -y dnsdist unbound bind-utils` (if EPEL's dnsdist is older than 1.8, use PowerDNS's `dnsdist-19` repository instead and say so in the commit); download lego for linux arm64 at a pinned version, checking a pinned sha256 (the same pattern as `signing_helper` in `infra/vpn/locals.tf`; record the version and checksum at the top of `setup.sh`); write `/etc/lego/env` from stdin when missing; generate `/etc/dnsdist/api-key` when missing; issue the certificate when `/var/lib/lego/certificates/_.dns.ashutosh-pandey.com.crt` is missing, then `dns-ctl cert-installed`; `dns-ctl hostname` (creates the label); `firewall-cmd --permanent --zone=public --add-port=853/tcp`, reload, then restart `dns-fallback.service` if it was active (the Pi-hole design's reload rule); `dns-ctl set-public-ip "$2"`; `restorecon -R` on every installed path; enable and start `unbound`, `dnsdist`, `lego-renew.timer`. If lego refuses to run without `--email`, stop and ask the owner which address to use; do not invent one.

- [ ] **Step 5: Run, expect pass** — `bash infra/vpn/dns/test.sh` prints `ok`.

- [ ] **Step 6: Commit** — `feat(vpn): dnsdist, Unbound and lego setup for Private DNS (#655)`

### Task 3: Pi-hole behind dnsdist

**Files:**
- Modify: `infra/vpn/pihole/pihole.container` (upstream, health check)
- Modify: `infra/vpn/pihole/pihole-ctl.sh` (fallback target, messages, checks)
- Modify: `infra/vpn/pihole/dns-fallback.service` (description)
- Modify: `infra/vpn/pihole/setup.sh` (guard, messages)
- Modify: `infra/vpn/pihole/test.sh`

**Interfaces:**
- Consumes: dnsdist answering on `127.0.0.1:5300` (Task 2).
- Produces: fallback rules `rule family="ipv4" destination address="10.66.66.1" forward-port port="53" protocol="udp" to-port="5300"` and the same for `tcp` (local redirect, no `to-addr`). `pihole-ctl check` in fallback mode probes `dig @127.0.0.1 -p 5300` instead of `1.1.1.1`.

- [ ] **Step 1: Update `test.sh` to the new rule strings and add cases**

- `RULE_UDP`/`RULE_TCP` become the strings above; every existing assertion about the fallback keeps passing with them.
- `setup.sh` exits 1 with `run ops.sh dns install first` and installs nothing (no files under `$PIHOLE_ROOT/etc`, `dns-fallback` not enabled) when the `dig` stub reports no answer on `127.0.0.1 -p 5300`.
- No message or rule mentions `1.1.1.1` (`grep -c 1.1.1.1` over the three changed files is 0).

- [ ] **Step 2: Run, expect failure** — `bash infra/vpn/pihole/test.sh` fails on the rule strings.

- [ ] **Step 3: Implement**

`pihole.container`: `FTLCONF_dns_upstreams=127.0.0.1#5300`; `HealthCmd` resolves a real domain through the upstream and fails on an empty answer, e.g. `sh -c 'dig +short +tries=1 +time=3 @10.66.66.1 example.com | grep -qE "^[0-9.]+$"'` (confirm on the VM that podman runs it through a shell; if not, use the exec form). `pihole-ctl.sh`: `UPSTREAM` becomes `127.0.0.1#5300` for messages, the rules above, fallback check probes `dig +short @127.0.0.1 -p 5300`. `setup.sh`: the guard runs before step 1.

- [ ] **Step 4: Run, expect pass** — `bash infra/vpn/pihole/test.sh` prints `ok`.

- [ ] **Step 5: Commit** — `feat(vpn): Pi-hole upstream and fallback through dnsdist (#655)`

### Task 4: Terraform for port 853 and the DNS records

**Files:**
- Modify: `infra/vpn/network.tf` (ingress TCP 853 from `0.0.0.0/0`, commented)
- Modify: `infra/vpn/versions.tf`, `infra/vpn/providers.tf` (add `vercel/vercel ~> 5.15`, token from a variable)
- Create: `infra/vpn/dns.tf`
- Modify: `infra/vpn/variables.tf`, `infra/vpn/terraform.tfvars.example` (`vercel_api_token` sensitive, `desec_domain`)
- Modify: `infra/vpn/locals.tf` (`pihole_files` still embedded; nothing from `dns/` is embedded)

**Interfaces:**
- Produces: `vercel_dns_record.dns_wildcard` (`*.dns` A → `oci_core_instance.vpn.public_ip`, TTL 300) and `vercel_dns_record.dns_acme` (`_acme-challenge.dns` CNAME → `_acme-challenge.${var.desec_domain}.`, TTL 300), both with `team_id = "team_bSWug4zpM7jfChbYKg7G4PMI"` and `domain = "ashutosh-pandey.com"`.

- [ ] **Step 1: Validate locally** — `terraform -chdir=infra/vpn fmt -check && terraform -chdir=infra/vpn validate` passes. (`init -upgrade` updates `.terraform.lock.hcl` for the new provider; commit it.)
- [ ] **Step 2: Confirm `user_data` still fits** — the existing `precondition` holds in `terraform plan` (Task 16 runs the plan; here, check the size with `terraform console` → `length(local.user_data)` < 32000).
- [ ] **Step 3: Commit** — `feat(vpn): open TCP 853 and add the Private DNS records (#655)`

### Task 5: `ops.sh dns` and the health checks

**Files:**
- Modify: `scripts/ops.sh` (`cmd_dns`, usage, menu, `remote_checks`, `check_public_dns`)
- Modify: `scripts/test-ops.sh`

**Interfaces:**
- Consumes: `dns-ctl` (Task 1), `setup.sh` (Task 2), Terraform output `public_ip`.
- Produces: `ops.sh dns status` (runs `dns-ctl status`), `ops.sh dns rotate` (confirm or `--yes`, runs `dns-ctl rotate`, prints the hostname), `ops.sh dns install` (stages `infra/vpn/dns/*` except `test.sh` like `pihole install` does, runs `setup.sh <stage> <public_ip>`; on first install prompts for the deSEC token without echo and passes it on stdin; `--no-input` without an existing token exits 2).

- [ ] **Step 1: Write the failing tests in `test-ops.sh`**

`dns` with no subcommand exits 2; `dns bogus` exits 2 and says `dns takes`; `--no-input dns rotate` exits 2 and mentions `--yes`; `help` mentions `dns status`, `dns rotate`, `dns install`.

- [ ] **Step 2: Run, expect failure** — `bash scripts/test-ops.sh` fails at `dns`.

- [ ] **Step 3: Implement**

`cmd_dns` modelled on `cmd_pihole`. `remote_checks`: the listening allowlist adds `tcp/0.0.0.0:853` and `udp|tcp/0.0.0.0:5300`; `dnsdist` and `unbound` join the unit loop; after the Pi-hole line, `if [ -x /usr/local/sbin/dns-ctl ]; then sudo /usr/local/sbin/dns-ctl check || true; else say WARN "Private DNS not installed (ops.sh dns install)"; fi`. `check_public_dns`: add `ok "public TCP 853 open (Private DNS)"`/`bad` when closed after install; and, when `openssl` is present, a TLS handshake to `<public_ip>:853` with SNI `nosuchlabel.dns.ashutosh-pandey.com` must get no DNS answer (dnsdist drops it).

- [ ] **Step 4: Run, expect pass** — `bash scripts/test-ops.sh` prints `ok`.
- [ ] **Step 5: Commit** — `feat(ops): dns status, rotate and install (#655)`

### Task 6: The collector (`dns_stats`)

**Files:**
- Create: `infra/vpn/agent/vpn_agent/dns_stats.py`
- Create: `infra/vpn/agent/tests/test_dns_stats.py`
- Create: `infra/vpn/agent/tests/fixtures/` (Pi-hole and dnsdist JSON; replaced by real captures in Task 16)
- Create: `infra/vpn/dns/dns-stats.service`, `infra/vpn/dns/dns-stats.timer` (root oneshot every 5 min, `ExecStart=/opt/vpn-agent/venv/bin/python -m vpn_agent.dns_stats`, `WorkingDirectory=/opt/vpn-agent`); `setup.sh` installs and enables them.

**Interfaces:**
- Produces, in `dns_stats.py` (pure, tested):
  - `mode(pihole_active: bool, fallback_active: bool) -> str` → `"pihole" | "fallback" | "both" | "none"`
  - `active_upstream(servers: list[dict]) -> str` → `"unbound"` if the server named `unbound` has `state` `"up"`, else `"quad9"` if any `quad9-*` is up, else `"none"`
  - `pihole_numbers(summary: dict, top_blocked: dict) -> dict` → `{queries24h, blocked24h, cached24h, blocklistDomains, gravityUpdatedAt, topBlocked: [{domain, count}] ≤ 10}`
  - `ten_minute_series(history: dict) -> dict` → `{start, step: 600, queries: list[int], blocked: list[int]}` (Pi-hole's `/api/history`, last 24 h)
  - `roll_hourly(hourly: dict | None, series: dict, now: int) -> dict` → `{start, step: 3600, queries, blocked}`, complete hours only, at most 168
  - `counter_deltas(prev: dict | None, cur: dict) -> dict` → per-key delta; a key whose value fell is a restart and its delta is the current value
  - `window_sum(window: list[list[int]], now: int, seconds: int = 86400) -> list[int]`
  - `build_item(**parts) -> dict` → the item below, without `pk`
- Produces, I/O (thin, not unit-tested beyond a smoke test): `main()` reads Pi-hole v6's API on `http://127.0.0.1/api` (`POST /api/auth` with `/root/pihole-admin-password`, `GET /api/stats/summary`, `GET /api/stats/top_domains?blocked=true&count=10`, `GET /api/history`, `DELETE /api/auth`), dnsdist's `http://127.0.0.1:8083/jsonstat?command=stats` and `/api/v1/servers/localhost` with `X-API-Key`, `systemctl is-active`, `needs-restarting -r`, `/proc/loadavg`, `/proc/meminfo`, `os.statvfs("/")`, `/proc/uptime`, the default-route interface's `tx_bytes`, the TLS certificate's `notAfter` and mtime, the label file, `podman image inspect`. Writes `/var/lib/dns-stats/item.json` (0640 root:vpn-agent, atomic rename) and keeps `/var/lib/dns-stats/state.json` (0600 root: hourly series, counter snapshots, the 24 h delta window, month tx bytes).
- The item (TypeScript `DnsReport` in Task 12 mirrors it):

```text
collectedAt:int  hostname:str|null  mode:str  dnsdist:bool  unbound:bool  upstream:str
tlsNotAfter:int|null  tlsRenewedAt:int|null
pihole: null | {queries24h, blocked24h, cached24h, blocklistDomains, gravityUpdatedAt, imageCreatedAt|null, topBlocked:[{domain,count}]}
dot: null | {queries24h, refused24h, rateLimited24h, distinctSources24h, latencyAvgUs}
vm: {load5Pct, memUsedMb, memTotalMb, diskUsedGb, diskTotalGb, uptimeS, rebootPending:bool, month:"YYYY-MM", txBytesMonth}
history: {tenMin:{start,step,queries,blocked}, hourly:{start,step,queries,blocked}}
```

A source that cannot be read (Pi-hole off, dnsdist down) is `null`, never zeros.

- [ ] **Step 1: Write the failing tests** (`test_dns_stats.py`)

```python
def test_mode():
    assert mode(True, False) == "pihole"
    assert mode(False, True) == "fallback"
    assert mode(True, True) == "both"
    assert mode(False, False) == "none"

def test_active_upstream_prefers_unbound_then_quad9():
    up = lambda n, s: {"name": n, "state": s}
    assert active_upstream([up("pihole","up"), up("unbound","up"), up("quad9-a","up")]) == "unbound"
    assert active_upstream([up("unbound","down"), up("quad9-a","down"), up("quad9-b","up")]) == "quad9"
    assert active_upstream([up("unbound","down"), up("quad9-a","down")]) == "none"

def test_counter_deltas_survive_a_restart():
    assert counter_deltas({"dot-queries": 900}, {"dot-queries": 40}) == {"dot-queries": 40}
    assert counter_deltas({"dot-queries": 900}, {"dot-queries": 950}) == {"dot-queries": 50}
    assert counter_deltas(None, {"dot-queries": 950}) == {"dot-queries": 0}

def test_window_sum_drops_entries_older_than_24h(): ...   # [[t, a, b], ...] summed per column for t > now - 86400
def test_roll_hourly_keeps_168_complete_hours(): ...
def test_ten_minute_series_from_fixture(): ...             # lengths equal, step 600
def test_top_blocked_at_most_ten(): ...
def test_item_has_only_ints_strs_bools_none_lists_dicts(): ...  # walk build_item(...) output; no float anywhere
def test_item_has_no_client_addresses():
    # The Pi-hole fixture includes client IPs; none appear in json.dumps(build_item(...)).
def test_item_under_20kb_with_full_history(): ...          # 144 ten-minute + 168 hourly points
def test_unreadable_source_is_null_not_zero(): ...         # build_item(pihole=None, dot=None, ...)["pihole"] is None
```

- [ ] **Step 2: Run, expect failure** — `cd infra/vpn/agent && .venv/Scripts/python -m pytest tests/test_dns_stats.py -q` (create the venv per `.claude/rules/lambda.md`'s pattern if missing). Expected: import error.
- [ ] **Step 3: Implement `dns_stats.py`.**
- [ ] **Step 4: Run, expect pass** — same command, all pass; then the whole suite `-q` passes.
- [ ] **Step 5: Commit** — `feat(vpn): collect Pi-hole, dnsdist and VM numbers for the dashboard (#655)`

### Task 7: The agent ships the `dns` item, and its grant

**Files:**
- Modify: `infra/vpn/agent/vpn_agent/main.py`
- Create: `infra/vpn/agent/tests/test_dns_ship.py`
- Modify: `infra/prod/account/vpn.tf` (`WriteServerState` `LeadingKeys` values `["server", "dns"]`)

**Interfaces:**
- Consumes: `/var/lib/dns-stats/item.json` (Task 6).
- Produces: `Agent(..., dns_item_path: str = DNS_ITEM_PATH)` with `DNS_ITEM_PATH = "/var/lib/dns-stats/item.json"`; `Agent.tick_dns() -> None`, called from `run_forever` on the report cadence; `dns_item_ok(data: object) -> bool` (a dict, no `pk` key, no float anywhere).

- [ ] **Step 1: Write the failing tests** (fake table as in `test_main.py`, temp file for the item)
  - a new file is put once as `{"pk": "dns", **data}`; an unchanged mtime is not put again;
  - a failed `put_item` is retried on the next tick (mtime not marked shipped);
  - a missing file does nothing and logs nothing at error level;
  - a file with a float or a `pk` key is not put and logs `dns item rejected`;
  - `tick_dns` raising never ends `run_forever` (it goes through `_guarded`).
- [ ] **Step 2: Run, expect failure.** `pytest tests/test_dns_ship.py -q`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect pass**; whole suite passes; `terraform -chdir=infra/prod/account fmt -check` passes.
- [ ] **Step 5: Commit** — `feat(vpn): agent writes the dns item; grant pk dns (#655)`

### Task 8: Runbook and changelog for Part A

**Files:**
- Modify: `docs/runbooks/vpn.md` (new "Private DNS" section), `CHANGELOG.md`

- [ ] **Step 1: Write the section**: what it does; the deSEC account and token (token policy limited to the zone's `_acme-challenge` TXT records); `ops.sh dns install|status|rotate`; the phone setup (Settings → Network → Private DNS → hostname; Chrome's secure DNS on "use current provider"); "signal but nothing loads → set Private DNS to Off or Automatic"; the alert email reaches the laptop, not the phone; install order on a rebuilt VM (`ops.sh dns install`, then `ops.sh pihole install`); the limits (carrier sees the hostname, Google, sites see the real IP without the VPN, US CDN answers, no YouTube/in-app blocking).
- [ ] **Step 2: Changelog** — `### Added` line for Private DNS, Unbound and Quad9 backup.
- [ ] **Step 3: Commit** — `docs(vpn): Private DNS runbook (#655)`

---

## Part B — Probe and alarms (PR 2, `Part of #655`)

### Task 9: Count the account's alarms and metrics

- [x] **Step 1:** Done 2026-12-06: 8 alarms in production (4 project, 4 organization Bedrock), no custom metrics; the Free Tier API forecasts 6.4 of 10 alarm-months organization-wide. Result: one alarm and one metric (Tasks 10 and 11).

### Task 10: Probe logic

**Files:**
- Create: `infra/prod/account/dns-probe/probe.py`
- Create: `infra/prod/account/dns-probe/test_probe.py`, `infra/prod/account/dns-probe/pytest.ini`
- Modify: `.github/workflows/deploy.yml` (one step after "Run VPN agent tests": `pytest -q` in `infra/prod/account/dns-probe`, same exit-code pattern, added to the failure condition)

**Interfaces:**
- Produces:
  - `build_query(name: str, qid: int) -> bytes` (type A, RD set, no EDNS)
  - `parse_answer(resp: bytes, qid: int) -> tuple[int, list[str]]` → `(rcode, IPv4 addresses)`; raises `ValueError` on a mismatched ID or truncated message
  - `measure(item: dict | None, now: int, lookup: Callable[[str, str], tuple[int, list[str]]], days_left: Callable[[str], int]) -> tuple[int, list[str]]` → `(healthy, reasons)`; `healthy` is 1 only when `reasons` is empty
  - `handler(event, context) -> dict` reads `TABLE` from the environment, `GetItem` `pk = "dns"`, opens DoT with `ssl.create_default_context()`, `minimum_version = TLSv1_3`, SNI and hostname check on, 5 s timeouts; publishes the single metric `Healthy` to namespace `bgm-looper/dns`, and logs `healthy` or each reason on one line.
- One metric and one alarm (ledger ruling 5: the organization's CloudWatch alarm usage is already 6.4 of the 10 free). Reasons in `measure`, exact strings:
  - `"no hostname"` when the item is missing or has no hostname (no lookups made).
  - `"lookup failed"` when `lookup` raises, or `example.com` does not return rcode 0 with an address other than `0.0.0.0`.
  - `"ad domain not blocked"` when the item is fresh (`collectedAt >= now - 900`), `mode == "pihole"`, and `ad.doubleclick.net` does not return `0.0.0.0`. Not checked when stale or Pi-hole is off.
  - `"certificate expires in N days"` when the handshake succeeded and `days_left` < 14.
  - `"on the Quad9 backup"` when the item is fresh and `upstream == "quad9"`.

- [ ] **Step 1: Write the failing tests**

```python
def test_query_round_trip():
    q = build_query("example.com", 0x1234)
    assert q[:2] == b"\x12\x34" and q[2] & 0x01   # RD bit
def test_parse_rejects_wrong_id(): ...
def test_no_item_is_unhealthy():
    assert measure(None, NOW, boom, boom) == (0, ["no hostname"])
def test_healthy_with_pihole_blocking(): ...      # example.com -> 93.184.215.14, ad -> 0.0.0.0, 60 days => (1, [])
def test_ad_unblocked_while_pihole_on(): ...      # (0, ["ad domain not blocked"])
def test_ad_not_required_when_pihole_off(): ...   # mode "fallback": example.com only => (1, [])
def test_stale_item_skips_ad_and_backup_checks(): ...
def test_quad9_upstream_is_unhealthy(): ...       # (0, ["on the Quad9 backup"])
def test_certificate_under_14_days(): ...         # (0, ["certificate expires in 13 days"])
def test_lookup_exception(): ...                  # (0, ["lookup failed"]), days_left not consulted
```

- [ ] **Step 2: Run, expect failure** — `cd infra/prod/account/dns-probe && python -m pytest -q`.
- [ ] **Step 3: Implement `probe.py`** (stdlib plus the runtime's `boto3`; no packaging).
- [ ] **Step 4: Run, expect pass.**
- [ ] **Step 5: Commit** — `feat(infra): DoT probe for Private DNS (#655)`

### Task 11: Lambda, schedule and alarms in Terraform

**Files:**
- Create: `infra/prod/account/dns-probe.tf`
- Modify: `infra/prod/account/backend.tf` (`hashicorp/archive ~> 2.7`), `.terraform.lock.hcl` (`terraform providers lock -platform=linux_amd64 -platform=windows_amd64`)
- Modify: `CHANGELOG.md`

**Interfaces:**
- Consumes: `aws_sns_topic.budget_alerts` (`budget.tf`), the table name `${var.project_name}-vpn`.
- Produces, all named `${var.project_name}-dns-*` or `-dns-probe` (inside the apply role's existing `ProjectNamedResources`, `EventRules` and `ProjectIam` grants, so no grant change is needed first):
  - `data.archive_file.dns_probe` (`probe.py` only), `aws_iam_role.dns_probe` + policy: `dynamodb:GetItem` on the table with `LeadingKeys` `["dns"]`; `cloudwatch:PutMetricData` with `cloudwatch:namespace` = `bgm-looper/dns`; logs to its own group.
  - `aws_cloudwatch_log_group.dns_probe` (`/aws/lambda/bgm-looper-dns-probe`, 14 days).
  - `aws_lambda_function.dns_probe`: `python3.12`, `arm64`, handler `probe.handler`, 128 MB, 30 s, env `TABLE`.
  - `aws_cloudwatch_event_rule.dns_probe` `rate(5 minutes)`, target, `aws_lambda_permission`.
  - One alarm, `bgm-looper-dns-unhealthy`: `Healthy` Minimum < 1, 300 s, 2 of 2, missing = breaching, alarm and OK actions to the topic. `alarm_description`: "Private DNS is down, its certificate expires within 14 days, or it is running on the Quad9 backup. /tools/dns and the bgm-looper-dns-probe log say which. Phone offline? Set Private DNS to Off or Automatic. Runbook: docs/runbooks/vpn.md, Private DNS."

- [ ] **Step 1:** `terraform -chdir=infra/prod/account fmt -check && terraform -chdir=infra/prod/account validate` pass (local `init` under `AWS_PROFILE=personal`).
- [ ] **Step 2:** The PR's Terraform comment shows only additions for these resources on `prod/account`.
- [ ] **Step 3: Commit** — `feat(infra): schedule the DNS probe and alarm by email (#655)`

---

## Part C — Dashboard (PR 3, `Closes #655`)

Before writing chart or stat-tile code, load the `dataviz` skill. Follow the existing tool-page design (`web/app/tools/vpn/page.tsx`, `VpnDashboard.tsx`). Read the relevant guide in `web/node_modules/next/dist/docs/` before writing route or page code.

### Task 12: Model and store

**Files:**
- Create: `web/lib/dns/model.ts`, `web/lib/dns/model.test.ts`, `web/lib/dns/store.ts`, `web/lib/dns/store.test.ts`

**Interfaces:**
- Produces:
  - `type DnsReport` mirroring the item in Task 6 (with `pk: "dns"`).
  - `dnsStatus(report: DnsReport | null, now: number): "missing" | "stale" | "fresh"` — stale when `now - collectedAt > 900`.
  - `percent(part: number, whole: number): string` — `"0%"` when `whole` is 0, one decimal under 10 %, else whole numbers.
  - `interface DnsStore { read(opts?: { consistent?: boolean }): Promise<DnsReport | null> }`; `getDnsStore(env = process.env): DnsStore | null` with the same rules as `getVpnStore` (memory store under `AUTHZ_MODE=local` without `VERCEL`; `VPN_TABLE_NAME` otherwise; `null` if neither). The memory store returns a fixed, fresh sample report (hostname `exampleexample0000.dns.ashutosh-pandey.com`).

- [ ] **Step 1: Write the failing tests** — `dnsStatus` for null, 899 s and 901 s old; `percent(0,0) === "0%"`, `percent(27,100) === "27%"`, `percent(5,1000) === "0.5%"`; `getDnsStore` returns null without config, the memory store under local mode, and the memory store's report is `fresh` at the current time; the Dynamo store calls `GetCommand` with `Key: { pk: "dns" }` (mock as in `web/lib/vpn/store.test.ts`).
- [ ] **Step 2: Run, expect failure** — `cd web && npx vitest run lib/dns`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect pass.**
- [ ] **Step 5: Commit** — `feat(web): DNS report model and store (#655)`

### Task 13: Route, gate and command

**Files:**
- Create: `web/app/api/dns/route.ts`, `web/app/api/dns/route.test.ts`
- Modify: `web/lib/route-gate.ts` (`ToolId` gains `"dns"`; `TOOLS` entry `{ id: "dns", href: "/tools/dns", name: "DNS", kind: "Network", blurb: "Pi-hole over Private DNS: what it blocked, whether it's up, and the VM behind it.", pageAction: "vpn:manage" }` placed after `vpn`; rows `{ methods: PAGE, path: /^\/tools\/dns$/, tool: "dns", action: "vpn:manage" }` and `{ methods: "*", path: /^\/api\/dns(\/.*)?$/, tool: "dns", action: "vpn:manage" }`; `"/api/dns"` in the gated prefixes)
- Modify: `web/lib/route-gate.test.ts`, `web/lib/site/commands.ts` (`open-dns`, label `open dns`, hint `See DNS health`, pushes `/tools/dns`), `web/lib/site/commands.test.ts`, `web/lib/authz/policies.test.ts` (`["vpn:manage", "dns"]` in the owner list; `"dns"` in the friends may-not-view list)

**Interfaces:**
- Consumes: `getDnsStore` (Task 12), `getVpnStore` (existing), `respond` from `web/lib/vpn/api.ts`.
- Produces: `GET /api/dns` → `200 { dns: DnsReport | null, server: ServerReport | null }`; `503 { error: "not_configured" }` when either store is null.

- [ ] **Step 1: Write the failing tests** — route returns both items from the memory stores; 503 without config; `actionFor` maps `GET /tools/dns` and `GET /api/dns` to `("dns", "vpn:manage")`; `isGatedPath("/api/dns")` is true; `lib/route-coverage.test.ts` passes; command list contains `open dns`; owner allowed and friends denied on `dns`.
- [ ] **Step 2: Run, expect failure** — `npx vitest run app/api/dns lib/route-gate lib/site lib/authz`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect pass**, then `npm test`.
- [ ] **Step 5: Commit** — `feat(web): gate /tools/dns and /api/dns behind vpn:manage (#655)`

### Task 14: Dashboard page

**Files:**
- Create: `web/components/dns/DnsDashboard.tsx`, `web/components/dns/DnsDashboard.test.tsx`, `web/components/dns/QueryChart.tsx`
- Create: `web/app/tools/dns/page.tsx` (same frame as the VPN page; heading "DNS"; intro "Pi-hole over Private DNS and the VPN, the resolver behind it, and the VM it runs on.")

**Interfaces:**
- Consumes: `GET /api/dns` (Task 13), `dnsStatus`, `percent` (Task 12), `serverStatus` and the peer formatting from `web/lib/vpn/model.ts` and `VpnDashboard.tsx` (reuse `ago` and `bytes` by moving them to `web/lib/format.ts` if no shared helper exists).
- Produces: sections in the spec's order, each with a heading: Status (mode, encrypted DNS, Unbound, upstream with `Backup: Quad9` called out, last report), Certificates (TLS days left, VM certificate days left from `server.certNotAfter`), Phone setup (hostname with a copy button, the Private DNS path, the "signal but nothing loads" line), Last 24 hours (queries, blocked share, cache share, average latency, `QueryChart` with the 10-minute series and a 7-day toggle for the hourly series), Top blocked, Usage (distinct sources, refused, rate-limited), VPN (peers as on `/tools/vpn`), VM (load, memory, disk, uptime, reboot pending, outbound this month against 10 TB, blocklist size and age, image age). Polls every 15 s while visible, like `VpnDashboard`.

- [ ] **Step 1: Write the failing tests**
  - fresh sample: shows the hostname, `27%`-style blocked share, `Pi-hole on`, and the top blocked domain;
  - `upstream: "quad9"` shows `Backup: Quad9`;
  - stale report: shows `Last report 20 min ago` and marks the numbers as old; missing report: shows the empty state (`The VM hasn't reported DNS numbers yet.`), no zeros;
  - `pihole: null` shows `Pi-hole is off` in that section rather than zeros;
  - copy button calls `navigator.clipboard.writeText` with the hostname.
- [ ] **Step 2: Run, expect failure** — `npx vitest run components/dns`.
- [ ] **Step 3: Implement** (SVG chart, no new dependency).
- [ ] **Step 4: Run, expect pass**; `npm run lint`; `npx tsc --noEmit`.
- [ ] **Step 5: Commit** — `feat(web): /tools/dns dashboard (#655)`

### Task 15: End to end and changelog

**Files:**
- Create: `web/e2e/dns.spec.ts`
- Modify: `CHANGELOG.md`, `docs/runbooks/vpn.md` (link the dashboard)

- [ ] **Step 1: Write the spec** — owner sees `/tools/dns` with the memory sample's hostname and a chart; a `friends` session gets the gate's denial; `/tools` lists DNS.
- [ ] **Step 2: Run** — `cd web && npm run test:e2e -- dns.spec.ts` (if `next build` exceeds Playwright's 180 s on this machine, build first and serve on 3100 as recorded for the VPN work). Expected: pass.
- [ ] **Step 3: Commit** — `test(web): /tools/dns end to end (#655)`

---

## Part D — Live rollout (owner actions marked)

### Task 16: Install and verify on the VM (before PR 1 merges)

- [ ] **Owner:** create a free deSEC account and a managed domain `acme.ashutosh-pandey.com` (deSEC suspended new `dedyn.io` names; `infra/vpn/dns.tf` delegates the subdomain with NS records), create a token limited to that domain (token policy: only `TXT` at `_acme-challenge`). Keep the token in Bitwarden. Add `vercel_api_token` to `infra/vpn/terraform.tfvars`.
- [ ] **Owner — Oracle sign-in:** `scripts/ops.sh login oci` (and `ops.sh login aws`).
- [ ] `terraform -chdir=infra/vpn plan -var-file=terraform.tfvars`: expect the security-list rule and two Vercel records added, nothing destroyed or replaced. Apply after the owner confirms.
- [ ] `ops.sh deploy-agent`, then `ops.sh dns install` (owner pastes the deSEC token at the prompt), then `ops.sh pihole install`, then `ops.sh health --deep`: every line OK, no unexpected listening ports.
- [ ] Capture real `/api/stats/summary`, `/api/stats/top_domains`, `/api/history` and dnsdist `jsonstat` and `servers` responses on the VM, scrub client addresses, replace the Task 6 fixtures, rerun the agent tests, commit.
- [ ] Confirm `ss -Htuln` shows Pi-hole on `127.0.0.1:53` as well as `10.66.66.1:53` (dnsdist's `pihole` server needs it); if not, adjust Pi-hole's listening settings and recheck.
- [ ] `sudo cat /var/lib/dns-stats/item.json` after one timer run: no client addresses, size < 20 KB.
- [ ] **Owner, phone:** Private DNS set to `ops.sh dns status`'s hostname; with the VPN off, an ad-block test page shows ads blocked and the Pi-hole query log (admin page over the VPN) shows the lookups arriving through dnsdist; with the VPN on (full tunnel), the same.
- [ ] `ops.sh pihole off --yes`: phone still resolves (unfiltered), a VPN device resolves; `ops.sh pihole on --yes`.
- [ ] `sudo systemctl stop unbound` for one minute: phone still resolves; `dns-stats` shows `upstream: "quad9"`; start it again and see `unbound`.
- [ ] TLS with a wrong SNI to `:853` from the laptop gets no answer.
- [ ] **Owner, phone, VPN off:** Netflix and Prime Video show the Indian catalogue and play without buffering; YouTube plays smoothly; HDFC login and a small Google Pay UPI payment work. If streaming is slow, add a targeted ECS rule for streaming CDN domains only (owner chose option A: no ECS unless this check shows a problem). If a banking app misbehaves, `ops.sh pihole off` to confirm Pi-hole is the cause, then allowlist the domain in the admin page.

### Task 17: After production applies (after PR 2 reaches `main`)

- [ ] The `dns` item appears in production's table within 5 minutes (`aws dynamodb get-item --table-name bgm-looper-vpn --key '{"pk":{"S":"dns"}}' --profile personal-ro --region us-east-1`).
- [ ] The alarm leaves `INSUFFICIENT_DATA` and reaches `OK`. One `ALARM` email right after the first apply, before the first probe, is possible; note it, do not chase it.
- [ ] Stop dnsdist for 12 minutes: the down email arrives at the laptop; start it: the recovery email arrives.
- [ ] After PR 3 reaches `main`: `/tools/dns` on production shows live numbers.
