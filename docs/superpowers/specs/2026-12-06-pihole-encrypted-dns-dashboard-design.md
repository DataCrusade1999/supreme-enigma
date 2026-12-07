# Pi-hole without the VPN, a DNS dashboard and down alerts — design

Written 2026-12-06. Builds on the Pi-hole design (`2026-11-29-pihole-vpn-dns-design.md`, #639) and the VPN design (`2026-11-28-oci-wireguard-vpn-design.md`, epic #591).

## Intent

Pi-hole today answers only at `10.66.66.1` inside the WireGuard tunnel, so the owner's Android phone gets ad blocking only while the VPN is up. The owner wants ad blocking on the phone with or without the VPN, an owner-only dashboard showing how DNS, the VPN and the VM are doing, and an email when DNS goes down. Later, the owner wants Pi-hole for every device on the home network; that is a separate phase, not this one.

The owner also asked that privacy and security be part of the plan: as little as possible of what they do online should be visible to anyone else.

Everything must cost nothing, on Oracle, AWS, Vercel and any third party.

## Goals

- The phone uses Android Private DNS (DNS over TLS, port 853) with a secret hostname under `ashutosh-pandey.com`, and gets Pi-hole's blocking on any network, VPN on or off.
- Only clients that know the secret hostname are served. The hostname can be rotated with one `ops.sh` command.
- No third party receives the owner's full list of lookups: the VM resolves recursively with Unbound instead of forwarding to Cloudflare, and validates DNSSEC. The one exception, chosen by the owner: while Unbound is down, lookups go to Quad9 over TLS, and the owner is emailed.
- An owner-only page, `/tools/dns`, shows DNS, VPN and VM health and Pi-hole totals, reachable from anywhere through the existing Cognito sign-in.
- An email to the owner when encrypted DNS stops answering correctly, and another when it recovers. The same alarm emails when the TLS certificate is close to expiry or DNS is on the Quad9 backup.
- The existing Pi-hole off/on switch and the fallback keep working, for VPN clients and Private DNS clients alike.

## Non-goals

- Home network coverage (router, TV). Its own phase later. Nothing here should make it harder: Pi-hole, Unbound and the dashboard carry over.
- DNS over HTTPS (port 443) or DNS over QUIC. Android Private DNS needs only DoT.
- Per-device statistics. With the secret hostname, every client that knows it looks the same.
- EDNS Client Subnet. The resolver sits in San Jose, so some CDNs may answer with US servers while the VPN is off. The owner chose privacy over that: no part of the phone's address is passed on. The rollout tests YouTube and one Indian streaming app with the VPN off; ECS can be revisited if they are slow.
- Telling the owner's phone apart from a stranger who learned the hostname. The dashboard shows counts that make a leak visible (see Dashboard), not identities.

## Anti-goals

- Any cost. No paid Oracle shape or service, no AWS spend outside the always-free tiers, no paid certificate or DNS service.
- An open resolver. Port 53 stays closed to the internet. Port 853 serves only the secret hostname and is rate-limited.
- The owner's browsing history leaving the VM. The per-domain query log stays on the VM (1 day, as today). The dashboard receives totals and the top blocked domains only, never allowed domains and never client addresses.
- Secrets in the public repo: the secret hostname, the deSEC token, the Pi-hole password and the TLS key never go into git, cloud-init or a CI secret.
- The owner's Vercel API token on the VM. The VM gets only a token for a throwaway DNS zone.
- Breaking the phone silently. Private DNS in strict mode fails closed, so an outage must reach the owner by email.

## Constraints

- The VM is the existing Oracle Always Free A1 (1 OCPU, 6 GB, Oracle Linux 9, aarch64) in San Jose, built by the local-only `infra/vpn` stack. No Oracle credential in CI or Vercel. No public SSH.
- `user_data` is 29,284 of 32,000 bytes, and the instance ignores `metadata` changes. New files have to fit (gzip them as `agent_files` are) or be installed by `ops.sh` and fetched another way on a rebuild. The running VM gets changes by `ops.sh`, never by re-creating it.
- (Planning: a rebuilt VM's VPN clients resolve through an interim Unbound on `10.66.66.1:53`, started by the Pi-hole setup that cloud-init runs when neither dnsdist nor `pihole-ctl` is there; `ops.sh pihole install` removes it. Owner's choice on 2026-12-06 over leaving VPN DNS down until the two installs.)
- The VM's public IP is ephemeral (`assign_public_ip = true`). It changes only on a rebuild, and the DNS record must follow it.
- India to San Jose is about 250 ms round trip. Every uncached lookup pays that, VPN or not. Unbound's prefetch and serve-expired, and Android's DoT connection reuse, reduce it; nothing free removes it.
- Android Private DNS strict mode: if the hostname does not resolve or the TLS handshake fails, the phone has no DNS until the owner turns Private DNS off.
- Android resolves the Private DNS hostname through the current network's resolver in plaintext, and DoT's TLS ClientHello carries it as SNI. The secret hostname keeps internet scanners out; it is not hidden from the owner's carrier or a Wi-Fi operator. Passive DNS datasets may eventually record it, so rotation matters.
- DynamoDB table `bgm-looper-vpn` is provisioned 2 RCU / 2 WCU (free tier), items at most 400 KB, writes cost 1 WCU per KB. The agent's role may write only `pk = "server"` today (`dynamodb:LeadingKeys`); the Vercel role may `GetItem` any key.
- Production's Terraform apply role (`bgm-looper-tf-apply-prod`) reaches Lambda, logs, SNS and alarms only under `bgm-looper-*` names, and has no EventBridge grant. A new service's grant ships in `infra/prod/account/terraform-ci-roles.tf` before the resource (see `.claude/rules/infra.md`).
- CloudWatch's always-free tier is 10 alarms and 10 custom metrics per account. Count what production already uses before adding.
- Vercel DNS records need `team_id = local.vercel_team_id`.
- `ops.sh` conventions from the Pi-hole design: subcommands with a menu entry, `--yes`, `--no-input`, exit 2 on bad input, `OK`/`WARN`/`FAIL` lines.

## Approaches

Three were considered.

- **A. Build on what exists. (Chosen.)** dnsdist terminates DoT on the VM and forwards to Pi-hole, which forwards to Unbound. A Let's Encrypt wildcard certificate is renewed on the VM through a CNAME-delegated deSEC zone. The VM agent adds DNS and VM metrics to DynamoDB, and a new `/tools/dns` page reads them. A Lambda in production probes DoT every 5 minutes and drives CloudWatch alarms that email through the existing budget-alerts topic. It reuses the agent, the sign-in, the topic and the Pi-hole setup.
- **B. Replace Pi-hole with AdGuard Home.** Native DoT, client IDs and a stats page, so less to build, but it discards the Pi-hole shipped in v1.17.0, its `ops.sh` commands and its fallback, and its dashboard would be reachable only over the VPN.
- **C. Grafana and Prometheus on the VM.** Richer charts, but reachable only over the VPN unless another public port and login are added, heavier to run, and it cannot report the VM's own death, so the outside probe from A is needed anyway.

The owner picked A.

Within A, the owner chose the secret hostname over an open `dns.ashutosh-pandey.com` (so the dashboard counts only the owner's use and scanners cannot use the resolver), and a single-purpose deSEC zone over putting the Vercel token on the VM. The owner accepted the privacy plan below, asked for email on outage, and chose a temporary Quad9-over-TLS backup while Unbound is down over failing closed.

## Design

### Request path

```
phone ──DoT :853, SNI <secret>.dns.ashutosh-pandey.com──▶ dnsdist (VM)
                                                          │ plain DNS, loopback
                                                          ▼
VPN clients ──:53 on 10.66.66.1──────────────────────▶ Pi-hole
                                                          │ 127.0.0.1#5335
                                                          ▼
                                                        Unbound ──▶ root/TLD/authoritative servers
```

- **dnsdist** listens on the VM's private address, port 853 (TCP), TLS 1.3 only, with the wildcard certificate. It answers only queries whose SNI equals the current secret hostname; anything else is refused or dropped (builder's choice, preferring the one that gives a scanner the least). It rate-limits per source address. It forwards to Pi-hole over loopback. It is the only new public listener.
- **Pi-hole** keeps its current setup. Its upstream changes from `1.1.1.1`/`1.0.0.1` to the upstream defined below (Unbound, else Quad9), on loopback. It must also accept queries from dnsdist (loopback) in addition to `wg0`; its listening mode changes accordingly, and the listening-ports check in `health --deep` is updated to the new allowlist.
- **Unbound** (Oracle Linux AppStream package) listens on `127.0.0.1:5335` only. Recursive, DNSSEC validation on, QNAME minimisation on, prefetch and serve-expired on, no logging of queries. It must not strip HTTPS/SVCB records, which browsers need for Encrypted Client Hello.
- **Fallback.** `dns-fallback.service` today forwards `10.66.66.1:53` to `1.1.1.1` when Pi-hole is off or failed. Private DNS clients go through dnsdist, so the fallback must cover them too: when Pi-hole is off, dnsdist's backend must answer. The builder picks the mechanism (for example a second dnsdist backend, Unbound, used only when Pi-hole is down, which keeps the no-Cloudflare property; or dnsdist pointed at the same forward). `ops.sh pihole off|on|status` and `health --deep` report and check the Private DNS path as well.
- **Off-switch fallback without Cloudflare (author's call, from the owner's privacy goal).** When Pi-hole is off or failed, both paths resolve through the upstream (Unbound, else Quad9; see below), unfiltered: dnsdist's public frontend switches to the upstream, and `dns-fallback.service`'s DNAT for `10.66.66.1:53` changes from `1.1.1.1:53` to the upstream. A DNAT to loopback needs `route_localnet` or a listener on `10.66.66.1`; the builder picks one and tests it from a VPN device. `health --deep`'s fallback checks change with it.
- **A dead Unbound must not leave Pi-hole "on" and failing (author's call).** Pi-hole's `HealthCmd` today queries `pi.hole`, which Pi-hole answers itself. It changes to resolve a real domain through Unbound, so a dead Unbound fails Pi-hole's health check and the start-limit reasoning of the Pi-hole design still ends in the fallback. Unbound runs with `Restart=always`. (Planning: changed. The `HealthCmd` stays local, `dig +short +norecurse +retry=0 @10.66.66.1 pi.hole`, with Pi-hole answering itself. A dead Unbound is covered by dnsdist moving to Quad9, and an end-to-end `HealthCmd` would leave Pi-hole failed past its start limit after any internet outage, so filtering would stay off after the outage ended.)
- **While Unbound is down: Quad9 over TLS (owner's decision).** The owner chose a temporary encrypted backup over failing closed, so the phone stays online. "Upstream" below means: Unbound while it answers, otherwise Quad9 (`dns.quad9.net`, DoT on 853, certificate validated), switching back automatically when Unbound answers again. Pi-hole's upstream and both off-switch fallbacks use this upstream, never Unbound or Quad9 directly. Suggested mechanism: a dnsdist pool on loopback with Unbound first and Quad9 second (first-available with health checks), which also makes Pi-hole's real-domain health check pass while on the backup, so Pi-hole keeps filtering. The builder may choose another mechanism that meets the same rule. Quad9 sees the VM's address, never the phone's. Quad9 is never used while Unbound answers.
- **Backup alert.** The `dns` item reports the active upstream (`unbound` or `quad9`). The dashboard shows it, and the probe counts being on the backup as unhealthy, so the same alarm emails (see Down alerts).
- **VPN clients unchanged.** Devices on the VPN keep `DNS = 10.66.66.1`. A phone with both the VPN and Private DNS on uses Private DNS. In a full tunnel its DoT connection to the VM's public IP enters the tunnel and arrives on `wg0` addressed to the public IP, which the VM does not hold (OCI NATs it). The builder must make that path work (for example a `wg` zone rule redirecting the public IP's port 853 to dnsdist) and verify it from the phone. Split tunnels already reach the public IP directly.

### Secret hostname and certificate

- **Hostname:** `<label>.dns.ashutosh-pandey.com`, where `<label>` is random, generated on the VM, at least 16 lowercase alphanumeric characters, stored root-only.
- **DNS:** one wildcard record, `*.dns.ashutosh-pandey.com` A → the VM's public IP, so the label never appears in any DNS zone. The record follows the instance's IP; the builder decides whether it lives in `infra/vpn` (with the Vercel provider, reading `oci_core_instance.vpn.public_ip`) or elsewhere.
- **Certificate:** Let's Encrypt, ECDSA, for `*.dns.ashutosh-pandey.com`, by DNS-01. A wildcard keeps the label out of Certificate Transparency logs, which scanners read. `_acme-challenge.dns.ashutosh-pandey.com` is a CNAME (in Vercel DNS, Terraform-managed) to a record in a free deSEC zone (a `dedyn.io` name or similar). The ACME client on the VM holds a deSEC token that can change only that zone. Renewal is automatic, runs well before expiry, and reloads dnsdist. Let's Encrypt lifetimes are shrinking; the renewal schedule must not assume 90 days.
- (Planning, 2026-12-06: deSEC suspended new `dedyn.io` names, so the deSEC zone is `acme.ashutosh-pandey.com`, delegated from Vercel by two NS records in `infra/vpn/dns.tf`. Owner's choice over putting the Vercel token on the VM.)
- **The owner creates the deSEC account** and its token by hand. The token goes to the VM by `ops.sh`, root-only, and to the owner's Bitwarden; never into git, Terraform state or CI.
- **Rotation:** `ops.sh dns rotate` generates a new label, switches dnsdist to it, and prints the new hostname. The old label stops working at once: a leak is the reason to rotate. It also writes the `dns` item immediately, so the probe Lambda picks up the new hostname on its next run instead of false-alarming for up to 5 minutes. The owner then updates the phone. No DNS or certificate change is needed, because both are wildcards.

### Agent metrics

The agent already polls every 30 s and writes `pk = "server"`. It adds a second item, `pk = "dns"`, written every 5 minutes (builder may tune):

- Mode: Pi-hole on / fallback / neither (same rule as `health --deep`), and whether dnsdist and Unbound are active.
- Current Private DNS hostname. The probe Lambda reads it from here, so rotation needs no Terraform or CI change. The dashboard shows it so the owner can copy it to the phone.
- TLS certificate expiry (Unix time) and the date of the last successful renewal.
- Pi-hole totals for the last 24 h: queries, blocked, blocked share, cache share. Top 10 blocked domains with counts. Never allowed domains, never client addresses.
- Response time (median, and a high percentile if dnsdist provides it cheaply).
- dnsdist: queries served over DoT, queries refused for a wrong or missing SNI, queries dropped by the rate limit, and the number of distinct source addresses that used the correct hostname in the last 24 h (a count only; addresses are never stored or sent).
- Blocklist size and last gravity update; Pi-hole image age.
- VM: CPU, memory, disk, uptime, reboot-pending, and outbound bytes this calendar month from the interface counters (Oracle's free allowance is 10 TB).
- History for the charts: 10-minute points for the last 24 h (Pi-hole's own history resolution) and hourly points for 7 days, kept inside the same item. (Planning: changed from 5-minute points; response time is dnsdist's average over the last 1,000 responses rather than a median; the numbers come from a root-run collector, `dns-stats`, that writes a snapshot the agent ships, so the agent stays unprivileged and the Pi-hole password stays root-only.) The item must stay well under 400 KB and its write must fit 2 WCU (about 12 KB every 5 minutes does).

The agent reads Pi-hole's numbers through Pi-hole v6's API on the VM, using the root-only admin password, and dnsdist's through its local console or metrics endpoint, bound to loopback only. A missing source (Pi-hole off, dnsdist down) is reported as such, never as zeros.

(Planning: the probe's own queries would inflate the counters. It marks them with EDNS0 option 65053 (local/experimental range, empty payload), and dnsdist sends those straight to the public pool, skipping `dot-queries` and the distinct-source tracking. They still go through Pi-hole, whose totals cannot be filtered, so the dashboard's Last 24 hours and Top blocked sections say they include about 576 probe queries a day, half of them `ad.doubleclick.net`.)

Grants: the agent role's `WriteServerState` `LeadingKeys` gains `dns` (in `infra/prod/account/vpn.tf`). The Vercel role already reads any key.

### Dashboard `/tools/dns`

- Owner-only, a new entry in `web/lib/route-gate.ts` with page route `/tools/dns` and read route `/api/dns`, both decided by the existing `vpn:manage` action, so no Cedar schema change is needed in any account. (Author's call: same owner, same VM.)
- Reads the `dns` item and the existing `server` item with `GetItem`, polls like `/tools/vpn`.
- Sections, top to bottom: status line (Pi-hole mode, encrypted DNS, Unbound, last seen); certificate days left (TLS and the VM's Roles Anywhere certificate); the Private DNS hostname with a copy button; 24 h totals and a 7-day queries-vs-blocked chart; top blocked domains; usage (distinct sources, refused, rate-limited); VPN peers (handshake and transfer, as `/tools/vpn` shows); VM (CPU, memory, disk, uptime, reboot pending, outbound this month against 10 TB, blocklist age, image age).
- Stale data is labelled: if `lastSeen` is older than a few minutes, the page says so instead of showing old numbers as current.
- Dev and stage have no VM; the page shows its empty state there, as `/tools/vpn` does.
- Follows the site's existing tool-page design and components.

### Down alerts

- A Lambda, `bgm-looper-dns-probe`, in production (`infra/prod/account`), Python, standard library only (no layer, no container), on a 5-minute schedule.
- Each run reads the hostname from the `dns` item, opens a DoT connection to it with SNI and full certificate validation, and sends two queries: a normal domain, which must resolve, and a known ad domain, which must come back blocked. It publishes one custom metric, `Healthy` (1/0): 0 when the lookups fail, when the certificate has under 14 days left, or when DNS is on the Quad9 backup. It logs which.
- One CloudWatch alarm, `bgm-looper-dns-unhealthy`: `Healthy` below 1 for 2 consecutive periods, missing data treated as breaching (so a probe that stops running also alerts). Alarm and OK actions both go to `bgm-looper-budget-alerts`, so the owner gets one email when it breaks and one when it recovers. The email names the three possible causes; the dashboard and the probe's log say which one. (Planning: one alarm instead of three, because the organization's CloudWatch alarm usage is already 6.4 of the 10 free alarm-months, and three more would leave almost no headroom.)
- (Planning: a `dns` item older than an hour adds the reason `stale report` and makes `Healthy` 0, so a dead collector or agent pages; the alarm description lists it as a fourth cause. Data older than 15 minutes only skips the ad-domain and Quad9 checks.)
- A Pi-hole that is intentionally off answers the ad domain unblocked. The probe must not alarm on that: it reads the mode from the `dns` item and only requires the ad domain blocked when Pi-hole is on.
- Grants: the Lambda's role can `GetItem` only `pk = "dns"`, publish metrics in its own namespace, and write its logs. The apply role already covers the schedule rule.
- The email cannot reach the phone during the outage it reports: in strict mode the phone has no DNS, so Gmail cannot fetch it. The alert is for the owner's laptop or any other device. There is no free channel that reaches a phone without DNS (SNS SMS is paid). On the phone the recovery is manual: signal or Wi-Fi but nothing loads means set Private DNS to Off or Automatic first. The runbook and the dashboard's phone-setup note say so. A free, open-source quick-settings tile for Private DNS (for example from F-Droid) makes that one tap; optional, the owner's choice.
- Cost: about 8,640 invocations a month against Lambda's 1 million free, one custom metric and one alarm inside CloudWatch's always-free 10 each, and two emails per outage.

### Privacy and security summary

- Carrier and Wi-Fi operators: Private DNS hides lookups. With the VPN on as well, they see only WireGuard to Oracle. The runbook says to use both on untrusted networks, and that the VPN gives sites a US IP, which some Indian banking or streaming apps reject.
- DNS companies: none sees the full list, because Unbound asks authoritative servers directly; only while Unbound is down does Quad9 see lookups, encrypted, from the VM's address. Cloudflare is no longer used anywhere. DNSSEC validation rejects forged answers.
- The VM: per-domain log for 1 day only. Totals and top blocked domains leave the VM; nothing else does.
- Public exposure: one new port, 853/TCP, open in the OCI security list and the firewalld `public` zone, served by dnsdist only. Port 53, the Pi-hole admin page and SSH stay closed. `health` (off the VM) checks that 853 answers only for the secret hostname and that 53 and 80 stay closed.
- Secrets: hostname label, deSEC token, TLS key, Pi-hole password are root-only on the VM and in the owner's Bitwarden where needed. None is in git, Terraform state or CI. The dashboard shows the hostname to the signed-in owner only.
- Limits stated in the runbook: Google sees a lot of what an Android phone does; sites see the owner's real IP without the VPN; Oracle could in principle inspect the VM's traffic; Pi-hole cannot block ads served from the content's own domain (YouTube, most in-app ads).

### `ops.sh`

New, each with a menu entry:

- `dns status`: hostname, dnsdist and Unbound state, certificate expiry, last renewal.
- `dns rotate`: new label (confirm or `--yes`), prints the new hostname.
- `dns install`: copies the dnsdist, Unbound and ACME files to the running VM and runs their setup. Idempotent. Takes the deSEC token on first install.
- `health --deep` gains the dnsdist, Unbound, certificate and Private DNS checks.

### Phone setup

Settings → Network → Private DNS → hostname, set to the value on the dashboard. Turn off Chrome's "Use secure DNS" custom provider if set, so Chrome uses the system's Private DNS. The runbook records this, along with how to turn Private DNS off quickly if the VM is down.

### Rollout, in order

1. (No grant change needed: the apply role's existing `EventRules`, `ProjectNamedResources` and `ProjectIam` statements already cover `bgm-looper-*` rules, functions, log groups, alarms and roles. Found while planning.)
2. deSEC account and token (owner), the CNAME and the wildcard A record.
3. `ops.sh dns install` on the running VM, then `health --deep`.
4. Agent update (`ops.sh deploy-agent`), dashboard and probe Lambda through `dev → stage → main`.
5. Owner sets Private DNS on the phone and checks blocking with the VPN off and on; then `ops.sh pihole off` and on, checking the phone keeps working.
6. Confirm the alarm path once: stop dnsdist briefly and wait for the email, then start it and wait for the recovery email.

## Left to the builder

- dnsdist from EPEL or PowerDNS's repository versus a Podman quadlet like Pi-hole; Unbound from AppStream.
- The ACME client (lego, acme.sh or certbot with a deSEC plugin) and the renewal timer.
- Refuse versus drop for a wrong SNI; the rate-limit numbers.
- The fallback mechanism for the Private DNS path (constraint above: Private DNS keeps working when Pi-hole is off).
- The full-tunnel path to the public IP on port 853, verified from the phone.
- Where the wildcard A record lives and how it follows the IP.
- How new files reach a rebuilt VM inside the `user_data` limit.
- Exact metric names, the probe's test domains, the 5-minute cadence and the history encoding.
- Tests: agent metric collection and the probe's DNS encoding and decision logic get unit tests (pytest); the dashboard gets Vitest tests and a Playwright check of the empty state; the VM side is checked by `health --deep`.
