#!/usr/bin/env bash
# Test for ops.sh argument handling. Needs no SSH, AWS or OCI session: the
# argument and confirm checks run before prepare_ssh.
set -uo pipefail

script="$(dirname "$0")/ops.sh"

fail() { echo "FAIL: $1" >&2; exit 1; }

# run_ops ARGS... sets rc, err and out.
run_ops() {
  err="$(bash "$script" "$@" 2>&1 >/dev/null </dev/null)"
  rc=$?
}

run_ops --no-input pihole
[ "$rc" = 2 ] || fail "pihole with no subcommand exits 2 (got $rc)"

run_ops --no-input pihole bogus
[ "$rc" = 2 ] || fail "pihole bogus exits 2 (got $rc)"
grep -q "pihole takes" <<<"$err" || fail "pihole bogus says 'pihole takes' (got: $err)"

for sub in off on; do
  run_ops --no-input pihole "$sub"
  [ "$rc" = 2 ] || fail "pihole $sub exits 2 without --yes (got $rc)"
  grep -q -- "--yes" <<<"$err" || fail "pihole $sub says --yes (got: $err)"
done

run_ops --no-input dns
[ "$rc" = 2 ] || fail "dns with no subcommand exits 2 (got $rc)"

run_ops --no-input dns bogus
[ "$rc" = 2 ] || fail "dns bogus exits 2 (got $rc)"
grep -q "dns takes" <<<"$err" || fail "dns bogus says 'dns takes' (got: $err)"

run_ops --no-input dns rotate
[ "$rc" = 2 ] || fail "dns rotate exits 2 without --yes (got $rc)"
grep -q -- "--yes" <<<"$err" || fail "dns rotate says --yes (got: $err)"

# check_public_dns with a closed 853: one warn line, no wrong-name probe, no failure.
fn="$(sed -n '/^check_public_dns()/,/^}/p' "$script")"
out853="$(
  # shellcheck disable=SC2034 # for the function eval brings in below
  FAILS=0
  ok() { echo "OK $*"; }
  warn() { echo "WARN $*"; }
  bad() { echo "BAD $*"; }
  info() { echo "INFO $*"; }
  tcp_open() { [ "$2" != 853 ] && [ "$2" != 53 ] && [ "$2" != 80 ] || return 1; }
  dig() { if [ "$1" = -h ]; then echo "+[no]tls"; else case "$*" in *+tls*) echo "DIG $*" ;; esac; return 1; fi; }
  eval "$fn"
  check_public_dns 192.0.2.1 2>&1
)"
grep -q "^WARN public TCP 853 is closed" <<<"$out853" || fail "closed 853 warns (got: $out853)"
grep -q "^BAD" <<<"$out853" && fail "closed 853 is not a failure (got: $out853)"
grep -q "wrong TLS name\|^DIG \|skipped the wrong" <<<"$out853" && fail "no wrong-name probe when 853 is closed (got: $out853)"

# dns-ctl rotate prints the new hostname itself; ops.sh must not print it again.
dnsfn="$(sed -n '/^cmd_dns()/,/^}/p' "$script")"
grep -q "dns-ctl rotate'" <<<"$dnsfn" || fail "dns rotate runs dns-ctl rotate alone"
grep -q "dns-ctl hostname" <<<"$dnsfn" && fail "dns rotate does not print the hostname a second time"
grep -q "dns_stats.py" <<<"$dnsfn" || fail "dns install checks the agent has dns_stats.py"
grep -qi "token" <<<"$dnsfn" && fail "dns install does not handle the deSEC token; the VM reads it itself"

help="$(bash "$script" help 2>&1)"
for w in "pihole status" "pihole off" "pihole on" "pihole install" "dns status" "dns rotate" "dns install"; do
  grep -q "$w" <<<"$help" || fail "help mentions '$w'"
done

echo ok
