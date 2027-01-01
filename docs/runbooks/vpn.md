# Runbook — VPN VM (Oracle Cloud)

## When to use this

Building, bootstrapping, reaching, updating, rebuilding or revoking the
WireGuard VM in `infra/vpn/`. The design is in
`docs/superpowers/specs/2026-11-28-oci-wireguard-vpn-design.md`.

The VM authenticates to AWS with IAM Roles Anywhere. Its client certificate is
signed by an offline CA: `infra/prod/account/vpn-ca.pem` is the public
certificate and the CA key is in the owner's password manager. The Roles
Anywhere profile accepts only the subject `CN=vpn-vm`.

## Prerequisites

- Shared prerequisites in [README.md](README.md#shared-prerequisites).
- OpenSSL, `ssh`, `scp` and the OCI CLI.
- The CA key from the password manager, written to a temporary file only while
  signing, then deleted.

## Plan and apply

Merging applies, as for the other stacks
([infra-apply-teardown.md](infra-apply-teardown.md)): a PR that touches `infra/vpn/` gets a
plan, and `main` applies the stack after `prod/account` and `prod/app`, once the owner
approves the run. To apply it by itself: `gh workflow run terraform.yml --ref main -f stack=vpn`.

GitHub signs in to Oracle without an API key. The job's GitHub token, with the sign-in
app's client ID and secret, is swapped for a session of about an hour
(`.github/scripts/oci-login.sh`). Pull requests and `dev` get `looper-plan`, which only
reads; the `terraform-prod` environment gets `looper-apply`. The users, and the rules that
pick one, are in `aws-org`'s `oci-ci/`.

The stack's values are in production's Parameter Store, under `/bgm-looper/terraform/`:

| Parameter | Type | What it is |
|---|---|---|
| `oci_client_id`, `oci_client_secret` | SecureString | The sign-in app. Replacing the secret means updating `aws-org`'s GitHub secrets too |
| `oci_domain_url` | String | Where the token is swapped: `aws-org`'s `oci-ci` output `domain_url` |
| `oci_tenancy_id` | String | The tenancy's OCID |
| `oci_compartment_id` | String | The `vpn` compartment's OCID: `aws-org`'s `oci` output `vpn_compartment_id` |
| `oci_availability_domain` | String | Where the VM runs. A different value would replace it |
| `vpn_ssh_public_key` | String | The VM's SSH key, read only when it is created |
| `vercel_api_token` | SecureString | Shared with production's other stacks |

If Oracle refuses the sign-in, the job's error has Oracle's reason. A run from another
branch is refused on purpose.

A local apply still works and is the way back when CI can't run: sign in as below, then, in Git Bash:

```bash
export AWS_PROFILE=personal
export TF_VAR_vercel_api_token=$(MSYS_NO_PATHCONV=1 aws ssm get-parameter --with-decryption \
  --name /bgm-looper/terraform/vercel_api_token --query Parameter.Value --output text \
  --profile personal --region us-east-1)
terraform -chdir=infra/vpn apply
```

It is also what a [deliberate rebuild](#deliberate-rebuild) uses.

## Sign in

```bash
aws sso login --profile personal
oci session authenticate --profile-name personal-oci --region us-sanjose-1
```

On Windows set `OCI_CLI_SUPPRESS_FILE_PERMISSIONS_WARNING=True` first. Every
`oci` command below takes `--profile personal-oci --auth security_token`.

Read the Terraform outputs from the repo root:

```bash
terraform -chdir=infra/vpn output -raw public_ip
terraform -chdir=infra/vpn output -raw private_ip
terraform -chdir=infra/vpn output -raw instance_id
terraform -chdir=infra/vpn output -raw bastion_id
```

## First plan: check the image

`source_id` is in `ignore_changes`, so the image picked at the first apply is
the one the VM keeps. Take the `source_id` from the first `terraform plan` and
look it up:

```bash
oci compute image get --image-id <source_id> \
  --query 'data."display-name"' \
  --profile personal-oci --auth security_token --region us-sanjose-1
```

It must be a standard `Oracle-Linux-9.x-aarch64-...` platform image. If it is
anything else, stop and fix the `oci_core_images` filter before applying.

## First check after any build

SSH in ([Reach the VM through the Bastion](#reach-the-vm-through-the-bastion)),
then:

```bash
cloud-init status --wait --long
```

It must say `status: done`. If it does not, read the failure:

```bash
sudo less /var/log/cloud-init-output.log
```

A fix to `cloud-init.yaml.tftpl` reaches a VM only through a
[deliberate rebuild](#deliberate-rebuild), because the instance ignores
`metadata` changes. The Pi-hole setup under `infra/vpn/pihole/` is the
exception: `ops.sh pihole install` applies it to the running VM. Agent code
changes go through [`deploy-agent.sh`](#update-the-agent).

Then check the host:

```bash
sudo pihole-ctl status                       # mode, and no FAIL lines
sudo firewall-cmd --get-zone-of-interface=wg0     # wg
sudo firewall-cmd --zone=wg --query-forward       # no
sudo firewall-cmd --zone=public --list-services   # no ssh, no cockpit
sudo firewall-cmd --policy=wg-out --list-rich-rules   # reject rules for 169.254.0.0/16 and 10.0.0.0/16, accept for 10.0.1.10 port 443
sudo ausearch -m avc -ts boot                # no denials
systemctl status wg-quick@wg0
sudo wg show wg0
```

Never run `wg show wg0 private-key` or `wg show wg0 dump`: both print the
server's private key.

## Reach the VM through the Bastion

The instance's SSH public key (`ssh_public_key`) is fixed at creation, because
Terraform ignores `metadata` afterwards. Back up the private key (for example
`~/.ssh/oci_vpn`) in the password manager next to the CA key. If it is lost and
no other key is on the VM, the only recovery is a
[deliberate rebuild](#deliberate-rebuild). `ssh-keygen -p -f ~/.ssh/oci_vpn`
adds a passphrase.

The VM has no public SSH. The Bastion accepts sessions only from the IPs on its
allowlist. Sign in to both clouds first ([Sign in](#sign-in)); run these from
the repo root in Git Bash.

`scripts/ops.sh ssh` does all of this section in one command: it sets the
allowlist to your current IP, reuses or creates the session, and connects
through it. `ops.sh tunnel` opens the port-2222 tunnel below, and
`ops.sh health --deep` runs the checks from
[First check after any build](#first-check-after-any-build). Run it from Git
Bash, not PowerShell's `bash`, which is WSL. The manual steps follow.

Open a port-forwarding session (valid 3 hours). The command waits until the
session is ready and prints its OCID:

```bash
export AWS_PROFILE=personal OCI_CLI_SUPPRESS_FILE_PERMISSIONS_WARNING=True
B=$(terraform -chdir=infra/vpn output -raw bastion_id)
IP=$(terraform -chdir=infra/vpn output -raw private_ip)
S=$(oci bastion session create-port-forwarding --bastion-id "$B" \
  --target-private-ip "$IP" --target-port 22 \
  --ssh-public-key-file ~/.ssh/oci_vpn.pub --session-ttl 10800 \
  --display-name owner --profile personal-oci --auth security_token \
  --wait-for-state SUCCEEDED --wait-for-state FAILED \
  --query 'data.resources[0].identifier' --raw-output)
echo "$S"
```

Open the tunnel and leave it running:

```bash
ssh -i ~/.ssh/oci_vpn -o ServerAliveInterval=30 -N -L 2222:$IP:22 \
  "$S@host.bastion.us-sanjose-1.oci.oraclecloud.com"
```

In another shell:

```bash
ssh -i ~/.ssh/oci_vpn -p 2222 opc@localhost
```

After a rebuild the VM has a new host key; run
`ssh-keygen -R "[localhost]:2222"` once before connecting, and
`ssh-keygen -R looper-vpn` for `ops.sh`, which saves the key under that name.

### When your public IP has changed

Session creation, or the tunnel, fails when your IP is not on the allowlist.
Sessions and tunnels already open keep working. Terraform creates the
Bastion with a placeholder that lets nobody in and ignores the allowlist after
that (#637, #673), so it is updated with the OCI CLI. `ops.sh ssh` and
`ops.sh tunnel` do this themselves. By hand:

```bash
IP=$(curl -s https://checkip.amazonaws.com)
oci bastion bastion update --bastion-id "$B" --client-cidr-list "[\"$IP/32\"]" \
  --force --wait-for-state SUCCEEDED --wait-for-state FAILED \
  --profile personal-oci --auth security_token
```

This replaces the list, so the old IP is gone. A `terraform plan` on
`infra/vpn` still says `No changes` afterwards.

### When the Bastion and the VPN both fail

Use the serial console: Oracle console → Compute → Instances → the VM →
Console connection → Create local connection, with `~/.ssh/oci_vpn.pub`. It
does not go through the Bastion or its IP allowlist. Logging in on it needs a
password for `opc`, which the VM does not have by default; set one over SSH
while you still have access (`sudo passwd opc`) if you want this path to be
ready.

## Reach the VM over the VPN

From a device connected to the VPN, SSH goes to the server's tunnel address and
the Bastion is not needed:

```bash
ssh -i ~/.ssh/oci_vpn opc@10.66.66.1
```

Clients use `10.66.66.1` for DNS. That address is Pi-hole, or dnsdist's
unfiltered path (Unbound, then Quad9 over TLS) while Pi-hole is off (see
[Pi-hole](#pi-hole) and [Private DNS](#private-dns)). Never OCI's VCN resolver
169.254.169.254: the `wg-out` policy rejects 169.254.0.0/16.

## Pi-hole

Pi-hole runs on the VM as a Podman container and answers DNS on the tunnel
address `10.66.66.1`, blocking ads and trackers for every app on a connected
device. Devices always use `10.66.66.1`, whether Pi-hole is on or off. When it
is off, firewalld forwards `10.66.66.1:53` to dnsdist on `127.0.0.1:5300`, which
resolves through Unbound and, only while Unbound does not answer, Quad9 over
TLS, so DNS keeps working without blocking. DNS and the admin page are reachable
only from VPN clients on `wg0`.

Pi-hole blocks with two lists: its default StevenBlack hosts list and HaGeZi
Multi Pro (`adblock/pro.txt`), which `setup.sh` adds. Pi-hole keeps lists in
`gravity.db`, not in its config, and updates them weekly. If a site or app
breaks, allowlist the domain in the admin page.

Run these from the repo root in Git Bash:

```bash
bash scripts/ops.sh pihole status    # mode (pihole or fallback), image date, checks
bash scripts/ops.sh pihole off       # no blocking; DNS through Unbound, Quad9 as backup
bash scripts/ops.sh pihole on        # blocking back; falls back to the forward if Pi-hole does not answer
bash scripts/ops.sh pihole install   # install or update the setup on the running VM
```

`off` survives reboots: it masks `pihole.service`, so the weekly reboot does
not turn blocking back on. Use it when a site breaks under blocking, and run
`on` afterwards. A forgotten `off` shows as a `WARN` in `health --deep`.
`on` leaves VPN clients without DNS for about 10 to 20 seconds while Pi-hole
starts. `on` and `off` ask for confirmation unless given `--yes`.

`ops.sh pihole off` is also the fix after someone runs `firewall-cmd --reload`
on the VM while Pi-hole is off. The reload drops the forward rules, and every
device loses DNS. `health --deep` reports the missing rules as `FAIL`;
`pihole off` adds them again.

**Never add a firewall rule with `--timeout` on the VM.** firewalld 1.3.4 blocks all traffic while it
reloads, and crashes there if a timed rule exists, so the VM answers nobody, the Bastion included
(2027-01-01, `dictionary changed size during iteration`). `ops.sh pihole install` reloads it. The way
out is a restart from Oracle's side, which loads the saved rules; then run the install again:

```bash
oci compute instance action --instance-id <instance_id> --action SOFTRESET \
  --profile personal-oci --auth security_token --region us-sanjose-1
```

If Pi-hole crashes and systemd gives up (3 starts in 600 seconds), the forward
turns on by itself. `ops.sh pihole on` brings Pi-hole back.

`ops.sh pihole install` copies the files in `infra/vpn/pihole/` from the working
tree to the running VM and runs the setup there. It is idempotent: run it once
to install, and again after editing those files. cloud-init still runs the setup
as bootstrap step 10. On a rebuilt VM dnsdist is not there yet, so the setup
only starts an interim Unbound on `10.66.66.1:53` for VPN clients and stops;
cloud-init does not fail. Run `ops.sh deploy-agent`, `ops.sh dns install` and
then `ops.sh pihole install` (see [Rebuilt or fresh VM](#rebuilt-or-fresh-vm)).
cloud-init's `user_data` is compressed once, as a whole: about 19,000 of Oracle's 32,000
bytes. The `VPN Terraform checks` job fails a PR that takes it over 24,000
(`infra/vpn/tests/user_data.tftest.hcl`).
`vpn_agent/dns_stats.py` isn't in cloud-init, from when there was no room;
`deploy-agent.sh` installs it.

Pi-hole also gives VPN devices the private address of the CMS server, `10.0.1.10`, for
`cms.`, `cms.dev.` and `cms.stage.ashutosh-pandey.com`, and the setup adds the firewall rule
that lets them reach it on port 443 and nothing else there. That is how the CMS's admin panels
open ([cms.md](cms.md#the-admin-panels)). The names are in `pihole.container`; names added in
Pi-hole's admin page don't work beside them. A phone on Private DNS gets the private address
too, so off the VPN those three names don't load on it.

The admin page is `http://10.66.66.1/admin`, over the VPN only. The password is in
Parameter Store ([The VM's secrets](#the-vms-secrets)), never in the repo. In Git
Bash, without `MSYS_NO_PATHCONV` the name turns into a Windows path:

```bash
MSYS_NO_PATHCONV=1 aws ssm get-parameter --name /vpn/pihole_admin_password --with-decryption \
  --query Parameter.Value --output text --profile personal --region us-east-1
```

The query log is kept for 1 day. When a site misbehaves, the admin page shows
what was blocked, and a domain can be allowed there.

Limits:

- It works only while the device is connected to the VPN.
- It cannot block ads served from the content's own domain (YouTube, most
  in-app ads).
- A browser's secure DNS or iCloud Private Relay bypasses it. Turn them off on
  VPN devices.

### Switching existing devices

The dashboard's DNS setting is stored, so existing VPN settings keep their old
DNS after the install. Switch over in this order:

1. Run `ops.sh pihole install`, then `ops.sh health --deep`.
2. From a device on the VPN with its current config, run `dig @10.66.66.1` for
   a normal domain and an ad domain. A full tunnel already routes
   `10.66.66.1`.
3. Run `ops.sh pihole off`, repeat the lookup from the device to prove the
   forward end to end, then run `ops.sh pihole on`. The host cannot test the
   forward path itself.
4. Change the dashboard's DNS setting to `10.66.66.1` and re-issue each device.

## Private DNS

Private DNS gives an Android phone Pi-hole's blocking on any network, with the
VPN on or off. The phone sends DNS over TLS to the VM's public address on TCP
853. dnsdist on the VM answers only when the TLS name is the secret hostname
`<label>.dns.ashutosh-pandey.com`, TLS 1.3 only, and drops everything else. The
label is random, at least 16 characters, generated on the VM and readable by
root only. Port 53, the Pi-hole admin page and SSH stay closed to the internet;
853 is the only public listener this adds.

The path is dnsdist, then Pi-hole, then dnsdist again on `127.0.0.1:5300`, whose
"upstream" pool is Unbound on `127.0.0.1:5335` and then Quad9. Because Pi-hole's
upstream is that pool, Pi-hole keeps filtering while Quad9 is the backup.
Unbound resolves recursively from the root servers with DNSSEC validation, so no
DNS company sees the full list of lookups. dnsdist's pool for Private DNS
clients is ordered:

1. Pi-hole.
2. Unbound directly, while Pi-hole is off or failed. Lookups are unfiltered.
3. Quad9 over TLS (`dns.quad9.net`, certificate validated), only while Unbound
   does not answer. Quad9 sees lookups from the VM's address, never the phone's.

`dns-fallback.service` sends VPN clients' `10.66.66.1:53` to dnsdist on
`127.0.0.1:5300` when Pi-hole is off, so VPN clients use the same Unbound, then
Quad9 path. Cloudflare is used nowhere. Port 5300 drops any source outside
`127.0.0.0/8` and `10.66.66.0/24`.

The certificate is Let's Encrypt, ECDSA, for `*.dns.ashutosh-pandey.com`. A
wildcard keeps the label out of Certificate Transparency logs. It is issued by
DNS-01: `_acme-challenge.dns` in the site's DNS (`infra/vpn/dns.tf`) is a CNAME
to `_acme-challenge.acme.ashutosh-pandey.com`, in a deSEC zone that the site's
DNS delegates with two NS records, and `*.dns` is an A record to the VM's public
IP, so no record names the label. `lego-renew.timer` checks daily and renews at 30 days left,
then restarts dnsdist.

dnsdist comes from Oracle's EPEL repo (`ol9_developer_EPEL`), which ships
disabled; `setup.sh` enables it. dnf-automatic installs security updates only,
and Oracle's EPEL publishes no security advisories, so dnf-automatic never
updates dnsdist. `dnsdist-upgrade.timer` runs `dnf upgrade -y dnsdist` weekly
and, when the version changed, restarts dnsdist only if the new binary accepts
the config (`dnsdist --check-config`). If it rejects it, the unit fails and the
old dnsdist keeps running until the next restart or reboot, which would start
the new binary: `systemctl status dnsdist-upgrade` shows the error. A new
version that fails to start shows up as the `bgm-looper-dns-unhealthy` alarm.

### deSEC account

The VM writes the challenge record with a deSEC token, so the token never needs
the site's Vercel credentials.

1. Create a free account at desec.io and a managed domain
   `acme.ashutosh-pandey.com`. deSEC stopped new `dedyn.io` names in 2026, so
   the zone is a subdomain of the site; `terraform apply` in `infra/vpn` creates
   its NS records (`ns1.desec.io`, `ns2.desec.org`) and the CNAME.
2. Create a token with a policy limited to that zone's `_acme-challenge` TXT
   records, not the account's default full-access token. The API needs a
   default policy (no writes) first, then
   `{"domain": "acme.ashutosh-pandey.com", "subname": "_acme-challenge",
   "type": "TXT", "perm_write": true}` on
   `POST /api/v1/auth/tokens/<id>/policies/rrsets/`.
3. Store the token in Parameter Store as `desec_token`
   ([The VM's secrets](#the-vms-secrets)). The first `ops.sh dns install` copies
   it to `/etc/lego/env` on the VM, readable by root only. It is never in git,
   Terraform state, cloud-init or CI.

### Commands

```bash
bash scripts/ops.sh deploy-agent  # first: installs the agent's dns_stats.py
bash scripts/ops.sh dns install   # copy infra/vpn/dns/ to the VM and run its setup
bash scripts/ops.sh dns status    # hostname, certificate dates, OK|WARN|FAIL checks
bash scripts/ops.sh dns rotate    # new secret hostname; the old one stops at once
```

`install` prints `next: run 'ops.sh deploy-agent'` when the VM's agent has no
`dns_stats.py`, and `next: run 'ops.sh pihole install'` when Pi-hole is not
installed yet.

The first `install` reads the deSEC token from Parameter Store, so the VM needs
its [first certificate](#first-certificate) by then; later runs keep the one in
`/etc/lego/env`. The setup installs dnsdist, Unbound and a pinned, checksum-verified `lego`, creates the label,
requests the certificate when there is none, opens 853/tcp in the `public` zone
and adds the `wg` zone redirect for the VM's public IP (a phone on the full
tunnel reaches the public address through `wg0`). It ends with `dns-ctl check`
and fails with a `WARNING` line when anything is wrong. It is idempotent: run it
again after editing `infra/vpn/dns/`.

When the first certificate request fails, the setup removes a token it read on
that run, so the next `install` reads it again.

Running `install` accepts Let's Encrypt's subscriber agreement on the owner's
behalf: lego runs with `--accept-tos`, for the first certificate and every
renewal.

`status` prints the hostname, the certificate's end date and last renewal, then
checks that dnsdist and Unbound are active and answer, the certificate is valid
(`WARN` under 14 days), the redirect rule is present, a TLS 1.3 handshake
succeeds, and only dnsdist listens on 853. `health --deep` runs the same
`dns-ctl check`, and `health` checks from outside that 853 is open and that a
TLS name other than the secret one gets no answer.

`rotate` asks for confirmation unless given `--yes`, writes a new label,
restarts dnsdist and prints the new hostname. The old label stops working at
once. Rotate it if it leaks. No DNS or certificate change is needed, because
both are wildcards.

### Rebuilt or fresh VM

On a VM from a fresh build, VPN clients resolve through an interim Unbound on
`10.66.66.1:53` (unfiltered, no Private DNS) until the owner runs, in this
order:

```bash
bash scripts/ops.sh deploy-agent
bash scripts/ops.sh dns install
bash scripts/ops.sh pihole install
```

In production, the probe and its alarm come from the `prod/account` apply,
after these.

cloud-init does not set Private DNS up. Its Pi-hole step finds no dnsdist and
no `pihole-ctl`, so it writes `/etc/unbound/conf.d/vpn-interim.conf` (listen on
`10.66.66.1:53`, answer `10.66.66.0/24` only), opens DNS in the `wg` zone and
starts Unbound. `pihole install` deletes that file once dnsdist's forward rules
carry VPN DNS, and restarts Unbound. Check it after a rebuild, before the three
commands: `dig @10.66.66.1 example.com` from a VPN client answers, and
`sudo ss -Htuln` on the VM shows Unbound on `10.66.66.1:53`.

cloud-init also leaves out the agent's `dns_stats.py` (there was
no room for it once), so `deploy-agent` comes first. `pihole install`
refuses to run before `dns install`. Both read their secret from Parameter
Store, so [First certificate](#first-certificate) comes before them.

A rebuilt VM has a new public IP and makes a new label. Run
`terraform -chdir=infra/vpn apply` so the `*.dns` record follows the new IP,
then set the new hostname (`ops.sh dns status`) on the phone.

### Phone setup

1. Read the hostname: `bash scripts/ops.sh dns status`.
2. Android: Settings, Network, Private DNS, Private DNS provider hostname, and
   enter the hostname.
3. In Chrome, leave secure DNS on "use current provider" so it does not bypass
   Private DNS.
4. Check a site loads, and that an ad domain does not.

If the phone shows signal or Wi-Fi but nothing loads, set Private DNS to Off or
Automatic first, then look into the cause. Strict mode has no DNS when the
hostname fails to resolve or the handshake fails, and the owner's phone cannot
fetch mail in that state.

### Alerts

The owner-only dashboard at https://ashutosh-pandey.com/tools/dns shows the
same state, the hostname and the query numbers.

The probe marks its queries with EDNS0 option 65053, and dnsdist leaves them out
of its DoT query count and distinct sources. They still pass through Pi-hole,
whose totals cannot leave them out: about 576 queries a day, half of them
`ad.doubleclick.net`, are in the dashboard's Last 24 hours and Top blocked
numbers.

One CloudWatch alarm, `bgm-looper-dns-unhealthy`, comes from the probe. It
emails the owner through the budget-alerts topic when DoT stops answering, when
the certificate has under 14 days left, when DNS is on the Quad9 backup, or when
the VM's `dns` report is over an hour old (`stale report` in the probe's log:
the collector or the agent has stopped), and again on recovery. The email goes
to the laptop's inbox, not the phone: with no DNS the phone cannot fetch mail,
and no free channel reaches a phone without DNS.

### Limits

- The carrier or Wi-Fi operator sees the secret hostname: Android resolves it in
  plaintext and TLS sends it as SNI. Passive DNS data may record it eventually,
  so rotate when in doubt. With the VPN on, the operator sees only WireGuard.
- Apps that do their own DNS, and a browser whose secure DNS names a provider,
  bypass Private DNS. Google's services still see whatever the phone sends them
  directly; Private DNS changes only who answers the lookups.
- Without the VPN, sites see the phone's real address. Through the VPN they see
  a US address, which some Indian banking and streaming apps reject.
- The resolver is in San Jose, so some CDNs answer with US servers while the VPN
  is off. There is no EDNS Client Subnet, so none of the phone's network is
  passed on. Streaming and banking apps (Netflix, Prime Video, HDFC, GPay) are
  checked with the VPN off at rollout. A targeted rule for streaming CDNs is
  added only if playback is slow.
- It cannot block ads served from the content's own domain: no YouTube, no
  in-app ads.
- Uncached lookups pay about 250 ms from India. Unbound's prefetch and
  serve-expired, and the phone reusing its connection, reduce it.
- While Quad9 is the backup, the VM's address and every lookup are visible to
  Quad9, encrypted in transit.

## First certificate

The bootstrap script leaves `/var/lib/vpn-agent/csr.pem`. That directory is mode
0700 and owned by `vpn-agent`, so it is read with `sudo`.

Run this from the repo root, pasted as one block. It works in a temporary
directory outside the repo, so a stray `git add -A` cannot stage the CA key.
It runs in a subshell, so the `trap` fires when the block ends, whether signing
succeeded or not, and the directory (CA key included) is gone. The certificate
is copied to the VM before that happens. `vpn-agent.service` has
`ConditionPathExists=/var/lib/vpn-agent/cert.pem`, so it does not start by
itself when the file appears; the block starts it.

```bash
(
  set -e
  action=start    # "restart" when rotating
  d=$(mktemp -d); trap 'stty echo 2>/dev/null; rm -rf "$d"' EXIT; umask 077
  ssh -i <key> -p 2222 opc@localhost 'sudo cat /var/lib/vpn-agent/csr.pem' > "$d/vm.csr"
  echo "Paste the CA key from the password manager (nothing is echoed), then press Enter and Ctrl-D:"
  stty -echo
  cat > "$d/ca.key"
  stty echo
  bash infra/vpn/scripts/sign-vm-cert.sh "$d/ca.key" "$PWD/infra/prod/account/vpn-ca.pem" "$d/vm.csr" "$d/vm-cert.pem" vpn-vm
  scp -i <key> -P 2222 "$d/vm-cert.pem" opc@localhost:cert.pem
  ssh -i <key> -p 2222 opc@localhost "sudo install -o vpn-agent -g vpn-agent -m 0644 cert.pem /var/lib/vpn-agent/cert.pem && rm cert.pem && sudo restorecon /var/lib/vpn-agent/cert.pem && sudo systemctl $action vpn-agent"
)
```

The signing script refuses any CSR whose subject is not exactly the name given last,
here `CN=vpn-vm`. The CMS instances' names are the only others it accepts.
The certificate is valid for 365 days.

Then read the agent's log:

```bash
ssh -i <key> -p 2222 opc@localhost 'sudo journalctl -u vpn-agent -n 20'
```

A `report written` line means the credentials work. A `credential_process` error
   means the certificate or the trust anchor is wrong.

## Check the agent's report

Without the dashboard:

```bash
aws dynamodb get-item --table-name bgm-looper-vpn --key '{"pk":{"S":"server"}}' \
  --profile personal-ro --region us-east-1
```

Production's `/tools/vpn` page shows the server online with endpoint
`<public_ip>:51820`. The page on dev and stage shows sample data.

## Rotate the certificate (yearly)

Do this before the certificate's `notAfter`:

```bash
ssh -i <key> -p 2222 opc@localhost 'sudo openssl x509 -in /var/lib/vpn-agent/cert.pem -noout -enddate'
```

Make a new CSR from the existing key, on the VM:

```bash
ssh -i <key> -p 2222 opc@localhost 'sudo -u vpn-agent openssl req -new -key /var/lib/vpn-agent/key.pem -subj /CN=vpn-vm -out /var/lib/vpn-agent/csr.pem'
```

Then run the block from [First certificate](#first-certificate) with
`action=restart`, and read the log as it describes.

## Update the agent

From the repo root. `deploy-agent.sh` copies `infra/vpn/agent/vpn_agent/*.py` and
`requirements.txt` to `/opt/vpn-agent/`, reinstalls the venv with
`--require-hashes`, runs `restorecon`, and restarts `vpn-agent`. `SSH_OPTS`
passes extra options to `ssh` and `scp`.

Over the VPN:

```bash
bash infra/vpn/scripts/deploy-agent.sh opc@10.66.66.1
```

Through the Bastion tunnel:

```bash
SSH_OPTS="-p 2222 -i <key>" bash infra/vpn/scripts/deploy-agent.sh opc@localhost
```

## The VM's secrets

Two `SecureString` parameters in account 223376380711, stored by hand:
`/vpn/desec_token` and `/vpn/pihole_admin_password`. The VM reads them through its
Roles Anywhere role, and only when it has no copy, so a rebuild needs no secret
typed in. Only that role and the administrator role can decrypt them (the
`protect-parameter-secrets` SCP in the `aws-org` repo). The agent runs with the same
role, so whoever takes over the agent can read both.

To store or replace one (Git Bash; the value is not shown as you type, and the
temporary file is deleted either way):

```bash
(
  name=desec_token
  read -rsp "Value: " value; echo
  file=$(cygpath -m "$(mktemp)"); trap 'rm -f "$file"' EXIT
  jq -n --arg n "$name" --arg v "$value" \
    '{Name: ("/vpn/" + $n), Value: $v, Type: "SecureString", Overwrite: true}' > "$file"
  aws ssm put-parameter --cli-input-json "file://$file" \
    --profile personal --region us-east-1
)
```

A running VM keeps its own copy. To give it a new value, delete the copy on the VM
and run the install again:

- `desec_token`: `sudo rm /etc/lego/env`, then `ops.sh dns install`
- `pihole_admin_password`: `sudo rm /root/pihole-admin-password`, then
  `ops.sh pihole install`

## Deliberate rebuild

Needed to apply a `cloud-init.yaml.tftpl` change, or after a reclamation. The
new VM has a new WireGuard server key and a new Roles Anywhere key, so every
device must be re-issued and the certificate re-signed.

1. In `infra/vpn/instance.tf`, temporarily delete the `prevent_destroy = true`
   line. Do not commit it.
2. Replace the instance:

   ```bash
   terraform -chdir=infra/vpn apply -replace=oci_core_instance.vpn
   ```

3. Restore the `prevent_destroy = true` line and check that `git diff` shows no
   change to `instance.tf`.
4. The new VM has a new host key. Remove the old one under each name it was
   saved as: `ssh-keygen -R "[localhost]:2222"` (the tunnel) and
   `ssh-keygen -R looper-vpn` (`scripts/ops.sh`).
5. Run [First check after any build](#first-check-after-any-build), then
   [First certificate](#first-certificate).
6. Re-issue every device's configuration from the dashboard. The old
   configurations name the old server key.
7. Set up DNS again: [Rebuilt or fresh VM](#rebuilt-or-fresh-vm).

## Revoke

To cut the VM off from AWS, set `enabled = false` on
`aws_rolesanywhere_trust_anchor.vpn` in `infra/prod/account/vpn.tf` and ship it
through `dev → stage → main`. For an immediate cut, disable the trust anchor in
the Roles Anywhere console in account `223376380711` (us-east-1) and make the
same edit in code, or the next apply turns it back on. Sign nothing new with the
CA until the cause is understood.

To stop the VPN itself, stop the instance:

```bash
oci compute instance action --instance-id <instance_id> --action STOP \
  --profile personal-oci --auth security_token --region us-sanjose-1
```

## Oracle reclamation email

Oracle reclaims Always Free compute instances it judges idle, and emails a
warning first. The email gives a deadline. Before it, check the instance's CPU,
network and memory metrics in the OCI console, and check that the VPN carries
traffic (`sudo wg show wg0` lists a recent handshake for a device).

If the instance is reclaimed anyway, rebuild it with
[Deliberate rebuild](#deliberate-rebuild). If Terraform reports the instance
missing, skip step 1 and run a plain `terraform apply`.

## Escalation

See [README.md](README.md#escalation). A VM that cannot be reached at all is
rebuilt, not repaired.
