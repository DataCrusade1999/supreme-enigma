#!/usr/bin/env bash
# pihole-ctl: switch VPN DNS between Pi-hole and a local redirect to dnsdist ($UPSTREAM).
# Installed as /usr/local/sbin/pihole-ctl and run as root on the VPN VM.
#
#   on             unmask and start Pi-hole; on failure, start the fallback and exit 1
#   off            mask Pi-hole and start the fallback
#   status         print the mode, the image date and the check lines
#   check          print OK|WARN|FAIL lines; exit 1 if any is FAIL
#   fallback-up    add the forward rules (called by dns-fallback.service)
#   fallback-down  remove the forward rules (called by dns-fallback.service)
set -euo pipefail

TUNNEL=10.66.66.1
UPSTREAM=127.0.0.1#5300
TEST_DOMAIN=example.com
AD_DOMAIN=ad.doubleclick.net
ZONE=wg
RULE_UDP='rule family="ipv4" destination address="10.66.66.1" forward-port port="53" protocol="udp" to-port="5300"'
RULE_TCP='rule family="ipv4" destination address="10.66.66.1" forward-port port="53" protocol="tcp" to-port="5300"'

fw() { firewall-cmd --zone="$ZONE" "$@"; }
rule_present() { fw --query-rich-rule="$1" >/dev/null 2>&1; }
unit_active() { systemctl is-active --quiet "$1"; }
# Prints the IPv4 answer lines. dig prints timeout text on stdout and exits 9
# when nothing answers, so a non-zero exit or a non-address line is no answer.
ask() {
  local out
  out="$(dig +short +time=2 +tries=1 "@$1" "$2")" || return 1
  grep -E '^[0-9]+(\.[0-9]+){3}$' <<<"$out"
}

fallback_up() {
  local r
  for r in "$RULE_UDP" "$RULE_TCP"; do
    if ! rule_present "$r"; then fw --add-rich-rule="$r" >/dev/null; fi
  done
}

fallback_down() {
  local r
  for r in "$RULE_UDP" "$RULE_TCP"; do
    if rule_present "$r"; then fw --remove-rich-rule="$r" >/dev/null; fi
  done
}

cmd_on() {
  local ok=1 answer
  systemctl unmask pihole.service
  systemctl reset-failed pihole.service || true
  systemctl disable dns-fallback.service
  systemctl start pihole.service || ok=0
  if [ "$ok" = 1 ]; then
    answer="$(ask "$TUNNEL" "$TEST_DOMAIN" || true)"
    if [ -z "$answer" ]; then ok=0; fi
  fi
  if [ "$ok" = 0 ]; then
    systemctl stop pihole.service || true
    systemctl enable --now dns-fallback.service
    echo "Pi-hole failed to start or answer; DNS is forwarded to $UPSTREAM"
    exit 1
  fi
  echo "Pi-hole is on"
}

cmd_off() {
  systemctl mask pihole.service
  systemctl enable --now dns-fallback.service
  fallback_up
  if ! rule_present "$RULE_UDP" || ! rule_present "$RULE_TCP"; then
    echo "Pi-hole is masked but the forward rules are missing"
    exit 1
  fi
  echo "Pi-hole is off (masked); DNS is forwarded to $UPSTREAM"
}

# Sets CHECK_RC. Probes run without -e so one failing probe does not stop the others.
CHECK_RC=0
cmd_check() {
  set +e
  local p=0 f=0 answer
  line() {
    echo "$1 $2"
    if [ "$1" = FAIL ]; then CHECK_RC=1; fi
  }
  unit_active pihole.service && p=1
  unit_active dns-fallback.service && f=1

  if [ "$p" = 1 ] && [ "$f" = 1 ]; then
    line FAIL "pihole.service and dns-fallback.service are both active"
  elif [ "$p" = 0 ] && [ "$f" = 0 ]; then
    line FAIL "neither pihole.service nor dns-fallback.service is active: VPN devices have no DNS"
  elif [ "$p" = 1 ]; then
    answer="$(ask "$TUNNEL" "$TEST_DOMAIN")"
    if [ -n "$answer" ]; then
      line OK "Pi-hole answers $TEST_DOMAIN"
    else
      line FAIL "Pi-hole does not answer $TEST_DOMAIN"
    fi
    answer="$(ask "$TUNNEL" "$AD_DOMAIN")"
    if grep -qx 0.0.0.0 <<<"$answer"; then
      line OK "Pi-hole blocks $AD_DOMAIN"
    else
      line WARN "Pi-hole does not block $AD_DOMAIN"
    fi
  else
    if rule_present "$RULE_UDP" && rule_present "$RULE_TCP"; then
      line OK "both forward rules are present"
    else
      line FAIL "forward rules missing (firewalld reloaded?): run ops.sh pihole off"
    fi
    answer="$(dig +short +time=2 +tries=1 @127.0.0.1 -p 5300 "$TEST_DOMAIN" | grep -E '^[0-9]+(\.[0-9]+){3}$')"
    if [ -n "$answer" ]; then
      line OK "dnsdist ($UPSTREAM) answers $TEST_DOMAIN"
    else
      line FAIL "dnsdist ($UPSTREAM) does not answer $TEST_DOMAIN"
    fi
    line WARN "Pi-hole is off; DNS forwarded to $UPSTREAM (ops.sh pihole on)"
  fi
}

cmd_status() {
  local mode=none p=0 f=0 img
  unit_active pihole.service && p=1
  unit_active dns-fallback.service && f=1
  if [ "$p" = 1 ] && [ "$f" = 1 ]; then
    mode=both
  elif [ "$p" = 1 ]; then
    mode=pihole
  elif [ "$f" = 1 ]; then
    mode=fallback
  fi
  echo "mode: $mode"
  img="$(podman image inspect --format '{{.Created}}' docker.io/pihole/pihole:latest 2>/dev/null)" || img=none
  echo "image: ${img:-none}"
  cmd_check
}

case "${1:-}" in
  on) cmd_on ;;
  off) cmd_off ;;
  status) cmd_status ;;
  check) cmd_check; exit "$CHECK_RC" ;;
  fallback-up) fallback_up ;;
  fallback-down) fallback_down ;;
  *) echo "usage: pihole-ctl on|off|status|check|fallback-up|fallback-down" >&2; exit 2 ;;
esac
