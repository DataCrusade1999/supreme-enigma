#!/usr/bin/env bash
# Install Private DNS on the VPN VM: dnsdist (DoT on 853), Unbound, lego and its
# renewal timer. Run as root: setup.sh <source-dir> <public-ip>
# The deSEC token is read from Parameter Store, only when /etc/lego/env is missing.
# Idempotent. DNS_ROOT (default empty) prefixes every destination path, for the
# test; the installed dns-ctl reads the same variable.
#
# Exit 0: dnsdist answers on 853 and 5300 (dns-ctl check passes).
# Exit 1: a WARNING line says what failed.
set -euo pipefail

# lego for linux arm64, pinned by checksum (lego_5.9.0_checksums.txt of the release).
LEGO_VERSION=5.9.0
LEGO_SHA256=3bce4a80ae89416ce3f31dc661e2a6e3c1e98e2c96217091f20bee46a9647dcc
LEGO_URL="https://github.com/go-acme/lego/releases/download/v$LEGO_VERSION/lego_v${LEGO_VERSION}_linux_arm64.tar.gz"

src="${1:?usage: setup.sh <source-dir> <public-ip>}"
public_ip="${2:?usage: setup.sh <source-dir> <public-ip>}"
R="${DNS_ROOT:-}"
ctl="$R/usr/local/sbin/dns-ctl"
lego="$R/usr/local/bin/lego"
env_file="$R/etc/lego/env"
lego_dir="$R/var/lib/lego"
cert="$lego_dir/certificates/_.dns.ashutosh-pandey.com.crt"
api_key="$R/etc/dnsdist/api-key"
units="$R/etc/systemd/system"

degraded() {
  echo "WARNING: $1; Private DNS is not working" >&2
  exit 1
}
# Any other failing command (not one tested by if, || or &&) ends the same way.
trap 'degraded "setup.sh failed at line $LINENO"' ERR

# Print one Parameter Store value, read as the agent through its AWS role (/vpn/* only).
read_parameter() {
  runuser -u vpn-agent -- env HOME=/var/lib/vpn-agent AWS_CONFIG_FILE=/etc/vpn-agent/aws-config \
    /opt/vpn-agent/venv/bin/python -Ic 'import boto3, sys
print(boto3.client("ssm").get_parameter(Name=sys.argv[1], WithDecryption=True)["Parameter"]["Value"], end="")' "$1"
}

# 1. The deSEC token, before anything is installed.
wrote_token=0
if [ ! -s "$env_file" ]; then
  token="$(read_parameter /vpn/desec_token)" || {
    echo "WARNING: could not read /vpn/desec_token from Parameter Store; nothing installed" >&2
    exit 1
  }
  if ! [[ "$token" =~ ^[A-Za-z0-9._-]+$ ]]; then
    echo "WARNING: the deSEC token has unexpected characters; nothing installed" >&2
    exit 1
  fi
  install -d -m 0700 "$(dirname "$env_file")"
  (umask 077; printf 'DESEC_TOKEN=%s\n' "$token" >"$env_file.tmp" && mv "$env_file.tmp" "$env_file")
  chmod 0600 "$env_file"
  wrote_token=1
fi

# 2. Packages. The dnsdist group comes from the dnsdist package.
dnf install -y oracle-epel-release-el9 || degraded "EPEL install failed"
# The repo ships disabled. It stays enabled so dnsdist-upgrade.timer can update dnsdist.
dnf config-manager --set-enabled ol9_developer_EPEL || degraded "enabling EPEL failed"
dnf install -y dnsdist unbound bind-utils policycoreutils-python-utils || degraded "package install failed"

# 3. Files.
install -d -m 0750 "$R/etc/dnsdist" "$R/etc/dnsdist/tls"
chown root:dnsdist "$R/etc/dnsdist" "$R/etc/dnsdist/tls"
install -D -m 0755 "$src/dns-ctl.sh" "$ctl"
install -D -m 0640 "$src/dnsdist.conf" "$R/etc/dnsdist/dnsdist.conf"
chown root:dnsdist "$R/etc/dnsdist/dnsdist.conf"
install -D -m 0644 "$src/unbound.conf" "$R/etc/unbound/conf.d/looper.conf"
install -D -m 0644 "$src/dnsdist-override.conf" "$units/dnsdist.service.d/override.conf"
install -D -m 0644 "$src/unbound-override.conf" "$units/unbound.service.d/override.conf"
install -D -m 0644 "$src/lego-renew.service" "$units/lego-renew.service"
install -D -m 0644 "$src/lego-renew.timer" "$units/lego-renew.timer"
install -D -m 0644 "$src/dns-stats.service" "$units/dns-stats.service"
install -D -m 0644 "$src/dns-stats.timer" "$units/dns-stats.timer"
install -D -m 0644 "$src/dnsdist-upgrade.service" "$units/dnsdist-upgrade.service"
install -D -m 0644 "$src/dnsdist-upgrade.timer" "$units/dnsdist-upgrade.timer"
systemctl daemon-reload

# 4. lego, verified before it is installed.
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
curl -fsSL --proto '=https' -o "$tmp/lego.tar.gz" "$LEGO_URL" || degraded "lego download failed"
echo "$LEGO_SHA256  $tmp/lego.tar.gz" | sha256sum -c - >/dev/null || degraded "lego checksum mismatch"
tar -xzf "$tmp/lego.tar.gz" -C "$tmp" lego
install -D -m 0755 "$tmp/lego" "$lego"

# 5. API key for dnsdist's webserver, generated on the VM and never printed.
if [ ! -s "$api_key" ]; then
  (umask 027; od -An -tx1 -N32 /dev/urandom | tr -d ' \n' >"$api_key")
  chmod 0640 "$api_key"
  chown root:dnsdist "$api_key"
fi

# 6. The label, before anything starts dnsdist: dnsdist.conf reads it at start.
"$ctl" hostname >/dev/null || degraded "label creation failed"

# 7. Certificate, only when lego has none.
if [ ! -s "$cert" ]; then
  DESEC_TOKEN="$(sed -n 's/^DESEC_TOKEN=//p' "$env_file")" DESEC_PROPAGATION_TIMEOUT=600 \
    "$lego" run --path "$lego_dir" --dns desec --domains '*.dns.ashutosh-pandey.com' \
    --key-type ec256 --accept-tos </dev/null || {
    # A token read on this run may be wrong: forget it so the next install reads it again.
    if [ "$wrote_token" = 1 ]; then rm -f "$env_file"; fi
    degraded "certificate issuance failed"
  }
  "$ctl" cert-installed || degraded "dnsdist failed to start with the new certificate"
fi

# 8. Port 853 on the public zone. The reload drops the runtime forward rules, so
# an active fallback is restarted to put them back, even when the reload fails.
fallback_active=0
if systemctl is-active --quiet dns-fallback.service; then fallback_active=1; fi
if ! firewall-cmd --permanent --zone=public --query-port=853/tcp >/dev/null 2>&1; then
  firewall-cmd --permanent --zone=public --add-port=853/tcp >/dev/null || degraded "firewalld port add failed"
fi
reload_ok=1
firewall-cmd --reload >/dev/null || reload_ok=0
if [ "$fallback_active" = 1 ]; then systemctl restart dns-fallback.service || true; fi
[ "$reload_ok" = 1 ] || degraded "firewalld reload failed"

# 9. The wg zone redirect for the public IP (after the reload, which drops it).
"$ctl" set-public-ip "$public_ip" >/dev/null || degraded "set-public-ip failed"

# 10.
restorecon -R "$ctl" "$lego" "$R/etc/dnsdist" "$R/etc/unbound/conf.d" "$R/etc/lego" "$lego_dir" \
  "$units/dnsdist.service.d" "$units/unbound.service.d" "$units/lego-renew.service" "$units/lego-renew.timer" \
  "$units/dns-stats.service" "$units/dns-stats.timer" "$units/dnsdist-upgrade.service" "$units/dnsdist-upgrade.timer"
# SELinux lets Unbound bind only dns_port_t ports; 5335 is not one by default.
# -a fails when the port already has a label, so -m covers the second run.
for proto in tcp udp; do
  semanage port -a -t dns_port_t -p "$proto" 5335 2>/dev/null ||
    semanage port -m -t dns_port_t -p "$proto" 5335 || degraded "SELinux label for $proto 5335 failed"
done

# 11. Restart rather than start, so a changed config is picked up.
systemctl enable unbound.service dnsdist.service lego-renew.timer dns-stats.timer dnsdist-upgrade.timer
systemctl restart unbound.service || degraded "unbound failed to start"
systemctl restart dnsdist.service || degraded "dnsdist failed to start"
systemctl start lego-renew.timer dns-stats.timer dnsdist-upgrade.timer

# 12. dnsdist's health checks need a moment after the restart.
for _ in 1 2 3 4 5; do
  if out="$("$ctl" check)"; then
    echo "$out"
    exit 0
  fi
  sleep 2
done
echo "$out"
degraded "dns-ctl check failed"
