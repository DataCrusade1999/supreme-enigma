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
`metadata` changes. The Pi-hole setup under `infra/vpn/pihole/` is the exception:
`ops.sh pihole install` applies it to the running VM. Agent code changes go through
[`deploy-agent.sh`](#update-the-agent).

Then check the host:

```bash
sudo pihole-ctl status                       # mode, and no FAIL lines
sudo firewall-cmd --get-zone-of-interface=wg0     # wg
sudo firewall-cmd --zone=wg --query-forward       # no
sudo firewall-cmd --zone=public --list-services   # no ssh, no cockpit
sudo firewall-cmd --policy=wg-out --list-rich-rules   # reject rules for 169.254.0.0/16 and 10.0.0.0/16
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
Sessions and tunnels already open keep working. Terraform sets the allowlist
from `bastion_client_cidr` only when it creates the Bastion and ignores it
after that (#637), so it is updated with the OCI CLI. `ops.sh ssh` and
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

Clients use `10.66.66.1` for DNS. That address is Pi-hole, or the plain forward
to 1.1.1.1 while Pi-hole is off (see [Pi-hole](#pi-hole)). Never
OCI's VCN resolver 169.254.169.254: the `wg-out` policy rejects 169.254.0.0/16.

## Pi-hole

Pi-hole runs on the VM as a Podman container and answers DNS on the tunnel
address `10.66.66.1`, blocking ads and trackers for every app on a connected
device. Devices always use `10.66.66.1`, whether Pi-hole is on or off. When it
is off, firewalld forwards `10.66.66.1:53` to 1.1.1.1, so DNS keeps working
without blocking. DNS and the admin page are reachable only from VPN clients
on `wg0`.

Run these from the repo root in Git Bash:

```bash
bash scripts/ops.sh pihole status    # mode (pihole or fallback), image date, checks
bash scripts/ops.sh pihole off       # no blocking; DNS forwarded to 1.1.1.1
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

If Pi-hole crashes and systemd gives up (3 starts in 600 seconds), the forward
turns on by itself. `ops.sh pihole on` brings Pi-hole back.

`ops.sh pihole install` copies the files in `infra/vpn/pihole/` from the
working tree to the running VM and runs the setup there. It is idempotent: run
it once to install, and again after editing those files. A rebuilt VM gets the
same files from cloud-init, which runs the setup as bootstrap step 10. If the
setup fails there, the forward stays running and cloud-init does not fail.
cloud-init's `user_data` is 29,284 of its 32,000-byte limit (base64, measured 2026-11-29), so
2,716 bytes are left for any future additions to cloud-init or its embedded
files.

The admin page is `http://10.66.66.1/admin`, over the VPN only. The password is
random, generated on the VM, and never in the repo:

```bash
bash scripts/ops.sh ssh -- sudo cat /root/pihole-admin-password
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
  bash infra/vpn/scripts/sign-vm-cert.sh "$d/ca.key" "$PWD/infra/prod/account/vpn-ca.pem" "$d/vm.csr" "$d/vm-cert.pem"
  scp -i <key> -P 2222 "$d/vm-cert.pem" opc@localhost:cert.pem
  ssh -i <key> -p 2222 opc@localhost "sudo install -o vpn-agent -g vpn-agent -m 0644 cert.pem /var/lib/vpn-agent/cert.pem && rm cert.pem && sudo restorecon /var/lib/vpn-agent/cert.pem && sudo systemctl $action vpn-agent"
)
```

The signing script refuses any CSR whose subject is not exactly `CN=vpn-vm`.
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

Production's `/tools/vpn` page exists only after the Phase 2 promotion
`dev → stage → main`; until then production has the table and no page. Once the
page is live it shows the server online with endpoint `<public_ip>:51820`.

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
