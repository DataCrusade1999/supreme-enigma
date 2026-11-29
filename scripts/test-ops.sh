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

help="$(bash "$script" help 2>&1)"
for w in "pihole status" "pihole off" "pihole on" "pihole install"; do
  grep -q "$w" <<<"$help" || fail "help mentions '$w'"
done

echo ok
