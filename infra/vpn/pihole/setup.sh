#!/usr/bin/env bash
# Install Pi-hole on the VPN VM. Run as root: setup.sh <source-dir>
# Idempotent. PIHOLE_ROOT (default empty) prefixes every destination path, for the test.
#
# Exit 0: Pi-hole is on, or was left off because it is masked.
# Exit 1: dnsdist does not answer (nothing installed), or the DNS fallback is running
# and Pi-hole failed to install or start.
set -euo pipefail

src="${1:?usage: setup.sh <source-dir>}"
root="${PIHOLE_ROOT:-}"
ctl="$root/usr/local/sbin/pihole-ctl"
quadlet="$root/etc/containers/systemd/pihole.container"
fallback_unit="$root/etc/systemd/system/dns-fallback.service"
data="$root/var/lib/pihole"
pw="$root/root/pihole-admin-password"

interim="$root/etc/unbound/conf.d/vpn-interim.conf"
# VPN devices reach the CMS server's admin panel, and nothing else in the network: cloud-init
# rejects 10.0.0.0/16 in this policy, and only a negative priority comes before that.
accept_cms='rule priority="-1" family="ipv4" destination address="10.0.1.10/32" port port="443" protocol="tcp" accept'
accept_dns='rule family="ipv4" source address="10.66.66.0/24" service name="dns" accept'

degraded() {
  echo "WARNING: $1; DNS is forwarded to dnsdist" >&2
  exit 1
}

# Until dnsdist and Pi-hole are installed, Unbound answers VPN clients on 10.66.66.1:53.
interim_up() {
  dnf install -y unbound || return 1
  install -d -m 0755 "$(dirname "$interim")" || return 1
  printf 'server:\n    interface: 10.66.66.1@53\n    access-control: 10.66.66.0/24 allow\n    ip-freebind: yes\n' >"$interim" || return 1
  restorecon "$interim" || return 1
  firewall-cmd --zone=wg --query-rich-rule="$accept_dns" >/dev/null 2>&1 || firewall-cmd --zone=wg --add-rich-rule="$accept_dns" >/dev/null || return 1
  firewall-cmd --permanent --zone=wg --query-rich-rule="$accept_dns" >/dev/null 2>&1 || firewall-cmd --permanent --zone=wg --add-rich-rule="$accept_dns" >/dev/null || return 1
  systemctl enable unbound.service && systemctl restart unbound.service
}

# 0. dnsdist (ops.sh dns install) is the upstream and the fallback target; without it
# neither Pi-hole nor the fallback has anything to resolve through. On a fresh VM
# (no pihole-ctl yet) start the interim Unbound; never once Pi-hole owns 10.66.66.1:53.
if ! dig +short +time=2 +tries=1 @127.0.0.1 -p 5300 example.com 2>/dev/null | grep -qE '^[0-9]+(\.[0-9]+){3}$'; then
  if [ ! -e "$ctl" ]; then
    interim_up || echo "WARNING: interim Unbound failed; VPN clients have no DNS" >&2
  fi
  echo "dnsdist does not answer on 127.0.0.1:5300: run ops.sh dns install first" >&2
  exit 1
fi

# Admin password, never printed. Read before step 3 stops a running Pi-hole.
if [ ! -f "$pw" ]; then
  v="$("$root/usr/local/sbin/read-secret" /vpn/pihole_admin_password)" || {
    echo "WARNING: could not read /vpn/pihole_admin_password; nothing changed" >&2
    exit 1
  }
  (umask 077; printf %s "$v" >"$pw")
fi

# 1. Files.
install -D -m 0755 "$src/pihole-ctl.sh" "$ctl"
install -D -m 0644 "$src/pihole.container" "$quadlet"
install -D -m 0644 "$src/dns-fallback.service" "$fallback_unit"
install -d -m 0755 "$data/etc"

# 2.
systemctl daemon-reload

# 3. DNS works from here on, whatever happens to Pi-hole or the firewall below.
systemctl enable --now dns-fallback.service

# The fallback's forward rules now carry VPN DNS: free 10.66.66.1:53 for Pi-hole.
if [ -e "$interim" ]; then
  rm -f "$interim"
  systemctl restart unbound.service || degraded "unbound restart failed"
fi

# 4. Permanent accept rules, then a reload. The reload drops the runtime forward
# rules, so the fallback is restarted to put them back, even when the reload fails.
for svc in dns http; do
  rule="rule family=\"ipv4\" source address=\"10.66.66.0/24\" service name=\"$svc\" accept"
  if ! firewall-cmd --permanent --zone=wg --query-rich-rule="$rule" >/dev/null 2>&1; then
    firewall-cmd --permanent --zone=wg --add-rich-rule="$rule" >/dev/null || degraded "firewalld rule add failed"
  fi
done
if ! firewall-cmd --permanent --policy=wg-out --query-rich-rule="$accept_cms" >/dev/null 2>&1; then
  firewall-cmd --permanent --policy=wg-out --add-rich-rule="$accept_cms" >/dev/null || degraded "firewalld rule add failed"
fi
if ! firewall-cmd --reload >/dev/null; then
  systemctl restart dns-fallback.service || true
  degraded "firewalld reload failed"
fi
systemctl restart dns-fallback.service

# 5. No trailing newline in the password: the env-type secret below would carry it.
(umask 077; tr -d '\n' <"$pw" >"$pw.tmp" && mv "$pw.tmp" "$pw")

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
"$ctl" on || exit $?

# 11. HaGeZi Multi Pro.
u=https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/pro.txt
n="$(podman exec pihole pihole-FTL sqlite3 /etc/pihole/gravity.db "INSERT OR IGNORE INTO adlist (address) VALUES ('$u'); SELECT changes();")" &&
  { [ "$n" = 0 ] || podman exec pihole pihole -g >/dev/null; } ||
  { echo "WARNING: blocklist or gravity update failed" >&2; exit 1; }
