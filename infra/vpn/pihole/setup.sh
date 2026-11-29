#!/usr/bin/env bash
# Install Pi-hole on the VPN VM. Run as root: setup.sh <source-dir>
# Idempotent. PIHOLE_ROOT (default empty) prefixes every destination path, for the test.
#
# Exit 0: Pi-hole is on, or was left off because it is masked.
# Exit 1: the DNS fallback is running and Pi-hole failed to install or start.
set -euo pipefail

src="${1:?usage: setup.sh <source-dir>}"
root="${PIHOLE_ROOT:-}"
ctl="$root/usr/local/sbin/pihole-ctl"
quadlet="$root/etc/containers/systemd/pihole.container"
fallback_unit="$root/etc/systemd/system/dns-fallback.service"
data="$root/var/lib/pihole"
pw="$root/root/pihole-admin-password"

degraded() {
  echo "WARNING: $1; DNS is forwarded to 1.1.1.1" >&2
  exit 1
}

# 1. Files.
install -D -m 0755 "$src/pihole-ctl.sh" "$ctl"
install -D -m 0644 "$src/pihole.container" "$quadlet"
install -D -m 0644 "$src/dns-fallback.service" "$fallback_unit"
install -d -m 0755 "$data/etc"

# 2.
systemctl daemon-reload

# 3. DNS works from here on, whatever happens to Pi-hole or the firewall below.
systemctl enable --now dns-fallback.service

# 4. Permanent accept rules, then a reload. The reload drops the runtime forward
# rules, so the fallback is restarted to put them back, even when the reload fails.
for svc in dns http; do
  rule="rule family=\"ipv4\" source address=\"10.66.66.0/24\" service name=\"$svc\" accept"
  if ! firewall-cmd --permanent --zone=wg --query-rich-rule="$rule" >/dev/null 2>&1; then
    firewall-cmd --permanent --zone=wg --add-rich-rule="$rule" >/dev/null || degraded "firewalld rule add failed"
  fi
done
if ! firewall-cmd --reload >/dev/null; then
  systemctl restart dns-fallback.service || true
  degraded "firewalld reload failed"
fi
systemctl restart dns-fallback.service

# 5. Admin password, generated on the VM and never printed.
# No trailing newline: the env-type secret below would carry it into the
# password, and a password typed into the admin page has none. A file written
# by an older version of this script is stripped in place.
if [ ! -f "$pw" ]; then
  (umask 077; mkdir -p "$(dirname "$pw")"; openssl rand -base64 24 | tr -d '\n' >"$pw.tmp" && mv "$pw.tmp" "$pw")
else
  (umask 077; tr -d '\n' <"$pw" >"$pw.tmp" && mv "$pw.tmp" "$pw")
fi

# 6. Podman is not on the VM until here; the secret needs it.
dnf install -y podman bind-utils || degraded "package install failed"
systemctl daemon-reload
# Replaced on every run, so a fixed password file reaches the secret. Pi-hole
# reads it at its next start, which step 10 does.
podman secret create --replace pihole_webpassword "$pw" >/dev/null

# 7.
systemctl enable --now podman-auto-update.timer

# 8.
podman pull docker.io/pihole/pihole:latest || degraded "Pi-hole image pull failed"

# 9.
restorecon -R "$ctl" "$root/etc/containers/systemd" "$fallback_unit" "$data"

# 10.
state="$(systemctl is-enabled pihole.service 2>/dev/null || true)"
if [ "$state" = masked ]; then
  echo "Pi-hole is off (masked); left off"
  exit 0
fi
exec "$ctl" on
