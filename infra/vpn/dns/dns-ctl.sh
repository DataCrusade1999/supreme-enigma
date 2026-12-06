#!/usr/bin/env bash
# dns-ctl: the Private DNS hostname, its certificate and its checks.
# Installed as /usr/local/sbin/dns-ctl and run as root on the VPN VM.
#
#   hostname             print <label>.dns.ashutosh-pandey.com, creating the label if missing
#   rotate               write a new label, restart dnsdist, refresh the dashboard stats
#   status               print the hostname, certificate dates and the check lines
#   check                print OK|WARN|FAIL lines; exit 1 if any is FAIL
#   cert-installed       copy lego's certificate and key to /etc/dnsdist/tls and restart dnsdist
#   set-public-ip <ip>   store the public IP and replace the wg zone redirect rule for it
#
# DNS_ROOT (default empty) prefixes every path, for the test.
set -euo pipefail

R="${DNS_ROOT:-}"
DOMAIN=dns.ashutosh-pandey.com
LABEL_FILE="$R/etc/dnsdist/label"
TLS_DIR="$R/etc/dnsdist/tls"
CERT="$TLS_DIR/cert.pem"
KEY="$TLS_DIR/key.pem"
LEGO_DIR="$R/var/lib/lego/certificates"
LEGO_NAME="_.$DOMAIN"
PUBLIC_IP_FILE="$R/etc/dnsdist/public-ip"
TEST_DOMAIN=example.com
ZONE=wg
WARN_SECONDS=1209600

fw() { firewall-cmd --zone="$ZONE" "$@"; }
fw_perm() { firewall-cmd --permanent --zone="$ZONE" "$@"; }
unit_active() { systemctl is-active --quiet "$1"; }
redirect_rule() {
  printf 'rule family="ipv4" destination address="%s" forward-port port="853" protocol="tcp" to-port="853"' "$1"
}
# Prints the IPv4 answer lines. dig prints timeout text on stdout and exits 9
# when nothing answers, so a non-zero exit or a non-address line is no answer.
ask() {
  local out
  out="$(dig +short +time=2 +tries=1 "@$1" -p "$2" "$3")" || return 1
  grep -E '^[0-9]+(\.[0-9]+){3}$' <<<"$out"
}

new_label() {
  local l=""
  while [ "${#l}" -lt 16 ]; do
    l="$(head -c 512 /dev/urandom | tr -dc 'a-z0-9' | head -c 20 || true)"
  done
  echo "$l"
}

write_label() {
  mkdir -p "$(dirname "$LABEL_FILE")"
  (umask 027; printf '%s\n' "$1" >"$LABEL_FILE")
  chmod 0640 "$LABEL_FILE"
  chown root:dnsdist "$LABEL_FILE"
}

# Runs as a plain statement, never inside $(...), so a failure stops the script.
# A half-written label is removed so the next call creates it again.
ensure_label() {
  if [ ! -s "$LABEL_FILE" ]; then
    write_label "$(new_label)" || { rm -f "$LABEL_FILE"; exit 1; }
  fi
}

cmd_hostname() {
  ensure_label
  echo "$(cat "$LABEL_FILE").$DOMAIN"
}

cmd_rotate() {
  local old new
  old="$(cat "$LABEL_FILE" 2>/dev/null || true)"
  new="$old"
  while [ "$new" = "$old" ]; do new="$(new_label)"; done
  write_label "$new"
  systemctl restart dnsdist
  # The label has changed: a stats failure (an agent without dns_stats.py) must
  # not hide the new hostname.
  systemctl start dns-stats.service ||
    echo "WARN: dns-stats.service did not start; the dashboard shows the old hostname until it runs (deploy-agent)" >&2
  echo "$new.$DOMAIN"
}

cmd_cert_installed() {
  mkdir -p "$TLS_DIR"
  (umask 027; cp "$LEGO_DIR/$LEGO_NAME.crt" "$CERT"; cp "$LEGO_DIR/$LEGO_NAME.key" "$KEY")
  chmod 0640 "$CERT" "$KEY"
  chown root:dnsdist "$CERT" "$KEY"
  systemctl restart dnsdist
}

cmd_set_public_ip() {
  local ip="${1:-}" old="" o
  if ! [[ "$ip" =~ ^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$ ]]; then
    echo "not an IPv4 address: $ip" >&2
    exit 2
  fi
  for o in "${BASH_REMATCH[@]:1}"; do
    if [ "$((10#$o))" -gt 255 ]; then echo "not an IPv4 address: $ip" >&2; exit 2; fi
  done
  if [ -s "$PUBLIC_IP_FILE" ]; then old="$(cat "$PUBLIC_IP_FILE")"; fi
  if [ -n "$old" ] && [ "$old" != "$ip" ]; then
    fw_perm --remove-rich-rule="$(redirect_rule "$old")" >/dev/null
    fw --remove-rich-rule="$(redirect_rule "$old")" >/dev/null
  fi
  fw_perm --query-rich-rule="$(redirect_rule "$ip")" >/dev/null 2>&1 ||
    fw_perm --add-rich-rule="$(redirect_rule "$ip")" >/dev/null
  fw --query-rich-rule="$(redirect_rule "$ip")" >/dev/null 2>&1 ||
    fw --add-rich-rule="$(redirect_rule "$ip")" >/dev/null
  mkdir -p "$(dirname "$PUBLIC_IP_FILE")"
  printf '%s\n' "$ip" >"$PUBLIC_IP_FILE"
  echo "public IP is $ip"
}

# Sets CHECK_RC. Probes run without -e so one failing probe does not stop the others.
CHECK_RC=0
cmd_check() {
  set +e
  local ip answer listeners end label
  line() {
    echo "$1 $2"
    if [ "$1" = FAIL ]; then CHECK_RC=1; fi
  }

  if unit_active dnsdist.service; then line OK "dnsdist: active"; else line FAIL "dnsdist: inactive"; fi
  if unit_active unbound.service; then line OK "unbound: active"; else line FAIL "unbound: inactive"; fi

  answer="$(ask 127.0.0.1 5300 "$TEST_DOMAIN")"
  if [ -n "$answer" ]; then
    line OK "dnsdist answers $TEST_DOMAIN on 127.0.0.1:5300"
  else
    line FAIL "dnsdist does not answer $TEST_DOMAIN on 127.0.0.1:5300"
  fi
  answer="$(ask 127.0.0.1 5335 "$TEST_DOMAIN")"
  if [ -n "$answer" ]; then
    line OK "unbound answers $TEST_DOMAIN on 127.0.0.1:5335"
  else
    line FAIL "unbound does not answer $TEST_DOMAIN on 127.0.0.1:5335"
  fi

  if [ ! -s "$CERT" ]; then
    line FAIL "TLS certificate is not installed ($CERT)"
  else
    end="$(openssl x509 -in "$CERT" -noout -enddate 2>/dev/null)"
    end="${end#notAfter=}"
    if ! openssl x509 -in "$CERT" -noout -checkend 0 >/dev/null 2>&1; then
      line FAIL "TLS certificate expired (not after $end)"
    elif ! openssl x509 -in "$CERT" -noout -checkend "$WARN_SECONDS" >/dev/null 2>&1; then
      line WARN "TLS certificate expires within 14 days (not after $end)"
    else
      line OK "TLS certificate valid (not after $end)"
    fi
  fi

  ip="$(cat "$PUBLIC_IP_FILE" 2>/dev/null)"
  if [ -z "$ip" ]; then
    line FAIL "no public IP stored: run dns-ctl set-public-ip <ip>"
  elif fw --query-rich-rule="$(redirect_rule "$ip")" >/dev/null 2>&1; then
    line OK "redirect rule for $ip is present"
  else
    line FAIL "redirect rule for $ip is missing (firewalld reloaded?): run dns-ctl set-public-ip $ip"
  fi

  label="$(cat "$LABEL_FILE" 2>/dev/null)"
  if [ -z "$label" ]; then
    line FAIL "no Private DNS label: run dns-ctl hostname"
  elif openssl s_client -connect 127.0.0.1:853 -servername "$label.$DOMAIN" -tls1_3 </dev/null >/dev/null 2>&1; then
    line OK "TLS 1.3 handshake on 127.0.0.1:853"
  else
    line FAIL "no TLS 1.3 handshake on 127.0.0.1:853"
  fi

  listeners="$(ss -Htlnp 'sport = :853')"
  if [ -z "$listeners" ]; then
    line FAIL "nothing listens on :853"
  elif grep -qv dnsdist <<<"$listeners"; then
    line FAIL "something other than dnsdist listens on :853"
  else
    line OK "only dnsdist listens on :853"
  fi
}

cmd_status() {
  local end=none renewal=none out
  ensure_label
  echo "hostname: $(cat "$LABEL_FILE").$DOMAIN"
  if [ -s "$CERT" ]; then
    out="$(openssl x509 -in "$CERT" -noout -enddate 2>/dev/null)" && end="${out#notAfter=}"
    renewal="$(date -r "$CERT" +%F 2>/dev/null)" || renewal=none
  fi
  echo "tls not after: $end"
  echo "last renewal: $renewal"
  cmd_check
}

case "${1:-}" in
  hostname) cmd_hostname ;;
  rotate) cmd_rotate ;;
  status) cmd_status ;;
  check) cmd_check; exit "$CHECK_RC" ;;
  cert-installed) cmd_cert_installed ;;
  set-public-ip) cmd_set_public_ip "${2:-}" ;;
  *) echo "usage: dns-ctl hostname|rotate|status|check|cert-installed|set-public-ip <ip>" >&2; exit 2 ;;
esac
