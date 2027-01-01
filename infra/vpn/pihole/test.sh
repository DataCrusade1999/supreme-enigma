#!/usr/bin/env bash
# Test for pihole-ctl.sh and setup.sh. Runs both against stubs of systemctl,
# firewall-cmd, dig, podman, dnf, restorecon and install, so it touches
# nothing outside a temp directory. The stub dir goes first on PATH because Git
# Bash ships a real install.
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT

fail() { echo "FAIL: $1" >&2; exit 1; }

RULE_UDP='rule family="ipv4" destination address="10.66.66.1" forward-port port="53" protocol="udp" to-port="5300"'
RULE_TCP='rule family="ipv4" destination address="10.66.66.1" forward-port port="53" protocol="tcp" to-port="5300"'
ACCEPT_DNS='rule family="ipv4" source address="10.66.66.0/24" service name="dns" accept'
ACCEPT_HTTP='rule family="ipv4" source address="10.66.66.0/24" service name="http" accept'
ACCEPT_CMS='rule priority="-1" family="ipv4" destination address="10.0.1.10/32" port port="443" protocol="tcp" accept'

bin="$dir/bin"
mkdir -p "$bin"

# systemctl: state is one file per unit under $STATE/{active,enabled,masked}.
# Starting pihole or dns-fallback stops the other, as Conflicts= does, and
# dns-fallback runs pihole-ctl on start and stop, as its ExecStart and ExecStop do.
cat >"$bin/systemctl" <<'EOF'
#!/usr/bin/env bash
S="$STATE"
echo "$*" >>"$S/systemctl-calls"
now=0
args=()
for a in "$@"; do
  case "$a" in
    --now) now=1 ;;
    --quiet | --no-pager) ;;
    *) args+=("$a") ;;
  esac
done
cmd="${args[0]:-}"
u="${args[1]:-}"
u="${u%.service}"

stop_unit() {
  if [ -e "$S/active/$1" ]; then
    rm -f "$S/active/$1"
    if [ "$1" = dns-fallback ]; then bash "$CTL" fallback-down >/dev/null; fi
  fi
  return 0
}

start_unit() {
  local n="$1"
  if [ -e "$S/masked/$n" ]; then echo "Unit $n.service is masked." >&2; return 1; fi
  if [ -e "$S/active/$n" ]; then return 0; fi
  if [ "$n" = unbound ] && [ -e "$S/unbound-broken" ]; then return 1; fi
  if [ "$n" = pihole ]; then
    stop_unit dns-fallback
    if [ -e "$S/pihole-broken" ]; then return 1; fi
  elif [ "$n" = dns-fallback ]; then
    stop_unit pihole
  fi
  touch "$S/active/$n"
  if [ "$n" = dns-fallback ]; then bash "$CTL" fallback-up >/dev/null; fi
  return 0
}

case "$cmd" in
  daemon-reload | reset-failed) exit 0 ;;
  mask) touch "$S/masked/$u" ;;
  unmask) rm -f "$S/masked/$u" ;;
  enable)
    touch "$S/enabled/$u"
    if [ "$now" = 1 ]; then start_unit "$u" || exit 1; fi
    ;;
  disable)
    rm -f "$S/enabled/$u"
    if [ "$now" = 1 ]; then stop_unit "$u"; fi
    ;;
  start) start_unit "$u" || exit 1 ;;
  stop) stop_unit "$u" ;;
  restart) stop_unit "$u"; start_unit "$u" || exit 1 ;;
  is-active)
    if [ -e "$S/active/$u" ]; then echo active; exit 0; fi
    echo inactive; exit 3
    ;;
  is-enabled)
    if [ -e "$S/masked/$u" ]; then echo masked; exit 1; fi
    if [ -e "$S/enabled/$u" ]; then echo enabled; exit 0; fi
    echo disabled; exit 1
    ;;
  *) echo "systemctl stub: unsupported $cmd" >&2; exit 2 ;;
esac
EOF

# firewall-cmd: runtime and permanent rule sets as files. --reload makes the
# runtime set equal to the permanent one. The policy wg-out has its own two files. Adding appends even a duplicate, so a
# missing "only if absent" check shows up as a second copy.
cat >"$bin/firewall-cmd" <<'EOF'
#!/usr/bin/env bash
S="$STATE"
zone=""; perm=0; action=""; rule=""
for a in "$@"; do
  case "$a" in
    --zone=*) zone="${a#--zone=}" ;;
    --policy=wg-out) zone=wg-out ;;
    --permanent) perm=1 ;;
    --reload) action=reload ;;
    --add-rich-rule=*) action=add; rule="${a#*=}" ;;
    --remove-rich-rule=*) action=remove; rule="${a#*=}" ;;
    --query-rich-rule=*) action=query; rule="${a#*=}" ;;
    *) echo "firewall-cmd stub: unexpected $a" >&2; exit 2 ;;
  esac
done
touch "$S/fw-runtime" "$S/fw-perm" "$S/fw-runtime-wg-out" "$S/fw-perm-wg-out"
if [ "$action" = reload ]; then
  # A failed reload is modelled at its worst: the runtime rules are gone.
  if [ -e "$S/reload-fails" ]; then : >"$S/fw-runtime"; : >"$S/fw-runtime-wg-out"; echo "reload failed" >&2; exit 1; fi
  cp "$S/fw-perm" "$S/fw-runtime"; cp "$S/fw-perm-wg-out" "$S/fw-runtime-wg-out"; echo success; exit 0
fi
case "$zone" in wg) suffix="" ;; wg-out) suffix=-wg-out ;; *) echo "firewall-cmd stub: wg or wg-out, not $zone" >&2; exit 2 ;; esac
f="$S/fw-runtime$suffix"
if [ "$perm" = 1 ]; then f="$S/fw-perm$suffix"; fi
case "$action" in
  add) printf '%s\n' "$rule" >>"$f"; echo success ;;
  remove) grep -vFx -- "$rule" "$f" >"$f.tmp"; mv "$f.tmp" "$f"; echo success ;;
  query) if grep -Fxq -- "$rule" "$f"; then echo yes; else echo no; exit 1; fi ;;
  *) exit 2 ;;
esac
EOF

cat >"$bin/dig" <<'EOF'
#!/usr/bin/env bash
server=""; domain=""; port=""
while [ $# -gt 0 ]; do
  case "$1" in
    @*) server="${1#@}" ;;
    +*) ;;
    -p) port="$2"; shift ;;
    *) domain="$1" ;;
  esac
  shift
done
if [ -n "$port" ]; then server="$server:$port"; fi
f="$STATE/dig/${server}_${domain}"
if [ -f "$f" ]; then cat "$f"; exit 0; fi
echo ";; connection timed out; no servers could be reached"
exit 9
EOF

cat >"$bin/podman" <<'EOF'
#!/usr/bin/env bash
case "$1 $2" in
  "pull "*)
    if [ -e "$STATE/pull-fails" ]; then echo "pull failed" >&2; exit 125; fi
    exit 0 ;;
  "secret exists") [ -e "$STATE/secrets/$3" ]; exit $? ;;
  "secret create")
    shift 2; replace=0
    if [ "$1" = --replace ]; then replace=1; shift; fi
    [ -f "$2" ] || { echo "podman stub: secret file $2 missing" >&2; exit 1; }
    if [ -e "$STATE/secrets/$1" ] && [ "$replace" = 0 ]; then echo "podman stub: secret name in use" >&2; exit 125; fi
    cp "$2" "$STATE/secrets/$1"; echo "stubsecretid"; exit 0 ;;
  "image inspect") echo "2026-11-20 00:00:00 +0000 UTC"; exit 0 ;;
  "exec pihole")
    echo "${*:3}" >>"$STATE/podman-exec"
    case "$3" in
      pihole-FTL)  # the adlist insert: print changes(), 1 the first time
        if [ -e "$STATE/adlist-present" ]; then echo 0; else touch "$STATE/adlist-present"; echo 1; fi ;;
      pihole) [ -e "$STATE/gravity-fails" ] && exit 1 ;;
    esac
    exit 0 ;;
  *) echo "podman stub: unsupported $*" >&2; exit 2 ;;
esac
EOF

cat >"$bin/dnf" <<'EOF'
#!/usr/bin/env bash
echo "$*" >>"$STATE/dnf-calls"
exit 0
EOF

cat >"$bin/restorecon" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF

# install: handles -d, -D and -m only, which is all setup.sh uses.
cat >"$bin/install" <<'EOF'
#!/usr/bin/env bash
mode=""; mkdirs=0; pos=()
while [ $# -gt 0 ]; do
  case "$1" in
    -m) mode="$2"; shift ;;
    -d) mkdirs=1 ;;
    -D) ;;
    *) pos+=("$1") ;;
  esac
  shift
done
if [ "$mkdirs" = 1 ]; then mkdir -p "${pos[@]}"; exit 0; fi
mkdir -p "$(dirname "${pos[1]}")"
cp "${pos[0]}" "${pos[1]}"
if [ -n "$mode" ]; then chmod "$mode" "${pos[1]}"; fi
exit 0
EOF
chmod +x "$bin"/*
export PATH="$bin:$PATH"

n=0
new_state() {
  n=$((n + 1))
  STATE="$dir/state$n"
  export STATE
  mkdir -p "$STATE"/{active,enabled,masked,secrets,dig,root,parameters}
  printf storedpassword >"$STATE/parameters/_vpn_pihole_admin_password"
  # read-secret, which dns/setup.sh installs: $STATE/parameters/<name> holds the value.
  mkdir -p "$STATE"/root/{root,usr/local/sbin}
  cat >"$STATE/root/usr/local/sbin/read-secret" <<'EOF'
#!/usr/bin/env bash
echo "$1" >>"$STATE/parameter-reads"
cat "$STATE/parameters/${1//\//_}" 2>/dev/null || { echo "ParameterNotFound" >&2; exit 1; }
EOF
  chmod +x "$STATE/root/usr/local/sbin/read-secret"
  export PIHOLE_ROOT="$STATE/root"
  export CTL="$here/pihole-ctl.sh"
  echo "93.184.216.34" >"$STATE/dig/10.66.66.1_example.com"
  echo "0.0.0.0" >"$STATE/dig/10.66.66.1_ad.doubleclick.net"
  echo "93.184.216.34" >"$STATE/dig/127.0.0.1:5300_example.com"
  cp -r "$here" "$STATE/src"
}

ctl() { bash "$here/pihole-ctl.sh" "$@"; }
run_setup() { bash "$STATE/src/setup.sh" "$STATE/src"; }
active() { [ -e "$STATE/active/$1" ]; }
enabled() { [ -e "$STATE/enabled/$1" ]; }
masked() { [ -e "$STATE/masked/$1" ]; }
has_runtime() { grep -Fxq -- "$1" "$STATE/fw-runtime"; }
mode_is() { local out; out="$(ctl status)"; grep -qx "mode: $1" <<<"$out"; }

test_off_then_check() {
  new_state
  ctl off >/dev/null || fail "off exits 0"
  mode_is fallback || fail "mode is fallback after off"
  has_runtime "$RULE_UDP" || fail "udp forward rule present after off"
  has_runtime "$RULE_TCP" || fail "tcp forward rule present after off"
  [ ! -s "$STATE/fw-perm" ] || fail "off writes no permanent rule"
  out="$(ctl check)"; rc=$?
  [ "$rc" = 0 ] || fail "check exits 0 after off (got $rc: $out)"
  grep -q "^WARN Pi-hole is off" <<<"$out" || fail "check prints the Pi-hole is off WARN"
}

test_reload_drops_rules() {
  new_state
  ctl off >/dev/null || fail "off exits 0"
  firewall-cmd --reload >/dev/null
  out="$(ctl check)"; rc=$?
  [ "$rc" = 1 ] || fail "check exits 1 after a reload (got $rc)"
  grep -q "^FAIL .*forward rules missing" <<<"$out" || fail "check reports forward rules missing"
  ctl off >/dev/null || fail "off exits 0 after a reload"
  has_runtime "$RULE_UDP" || fail "udp forward rule restored by off"
  has_runtime "$RULE_TCP" || fail "tcp forward rule restored by off"
}

test_on_failure_reverts() {
  new_state
  ctl off >/dev/null || fail "off exits 0"
  touch "$STATE/pihole-broken"
  ctl on >/dev/null; rc=$?
  [ "$rc" = 1 ] || fail "on exits 1 when Pi-hole is broken (got $rc)"
  mode_is fallback || fail "mode is fallback after a failed on"
  enabled dns-fallback || fail "dns-fallback is enabled after a failed on"
  has_runtime "$RULE_UDP" || fail "udp forward rule present after a failed on"
  has_runtime "$RULE_TCP" || fail "tcp forward rule present after a failed on"
  if active pihole; then fail "pihole is inactive after a failed on"; fi
}

test_on_no_answer_reverts() {
  new_state
  rm "$STATE/dig/10.66.66.1_example.com"
  ctl on >/dev/null; rc=$?
  [ "$rc" = 1 ] || fail "on exits 1 when Pi-hole starts but does not answer (got $rc)"
  mode_is fallback || fail "mode is fallback after on with no answer"
  has_runtime "$RULE_UDP" || fail "udp forward rule present after on with no answer"
  if active pihole; then fail "pihole is stopped after on with no answer"; fi
}

test_on_success() {
  new_state
  ctl off >/dev/null || fail "off exits 0"
  ctl on >/dev/null || fail "on exits 0"
  mode_is pihole || fail "mode is pihole after on"
  if enabled dns-fallback; then fail "dns-fallback is disabled after on"; fi
  if masked pihole; then fail "pihole is unmasked after on"; fi
  if has_runtime "$RULE_UDP"; then fail "forward rules are gone after on"; fi
}

test_fallback_dnsdist_silent() {
  new_state
  ctl off >/dev/null || fail "off exits 0"
  rm "$STATE/dig/127.0.0.1:5300_example.com"
  out="$(ctl check)"; rc=$?
  [ "$rc" = 1 ] || fail "check exits 1 when dnsdist is silent in fallback mode (got $rc)"
  grep -q "^FAIL dnsdist .* does not answer" <<<"$out" || fail "check prints the dnsdist FAIL line"
  grep -q "^WARN Pi-hole is off" <<<"$out" || fail "check keeps going after the FAIL"
}

test_neither_fails() {
  new_state
  out="$(ctl check)"; rc=$?
  [ "$rc" = 1 ] || fail "check exits 1 with both units inactive (got $rc)"
  grep -q "^FAIL .*no DNS" <<<"$out" || fail "check reports no DNS"
}

test_setup_pull_fails() {
  new_state
  touch "$STATE/pull-fails"
  err="$(run_setup 2>&1 >/dev/null)"; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 when the pull fails (got $rc)"
  grep -q "WARNING: Pi-hole image pull failed; DNS is forwarded to dnsdist" <<<"$err" || fail "setup prints the pull warning"
  active dns-fallback || fail "dns-fallback is active after a failed pull"
  enabled dns-fallback || fail "dns-fallback is enabled after a failed pull"
}

test_setup_keeps_off() {
  new_state
  ctl off >/dev/null || fail "off exits 0"
  run_setup >/dev/null 2>&1; rc=$?
  [ "$rc" = 0 ] || fail "setup exits 0 when left off (got $rc)"
  masked pihole || fail "pihole is still masked after setup"
  active dns-fallback || fail "dns-fallback is still active after setup"
}

test_setup_restores_rules_after_reload() {
  new_state
  touch "$STATE/pull-fails"
  systemctl enable --now dns-fallback.service
  has_runtime "$RULE_UDP" || fail "precondition: rules present before setup"
  run_setup >/dev/null 2>&1
  has_runtime "$RULE_UDP" || fail "udp forward rule present after setup"
  has_runtime "$RULE_TCP" || fail "tcp forward rule present after setup"
}

test_setup_reload_fails() {
  new_state
  touch "$STATE/reload-fails"
  err="$(run_setup 2>&1 >/dev/null)"; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 when the firewalld reload fails (got $rc)"
  grep -q "WARNING: firewalld reload failed; DNS is forwarded to dnsdist" <<<"$err" || fail "setup prints the reload warning"
  active dns-fallback || fail "dns-fallback is active after a failed reload"
  enabled dns-fallback || fail "dns-fallback is enabled after a failed reload"
  has_runtime "$RULE_UDP" || fail "udp forward rule present after a failed reload"
  has_runtime "$RULE_TCP" || fail "tcp forward rule present after a failed reload"
}

last_byte_is_newline() { [ "$(tail -c1 "$1" | wc -l)" -eq 1 ]; }

test_setup_password_has_no_newline() {
  new_state
  run_setup >/dev/null 2>&1 || fail "setup exits 0"
  pw="$PIHOLE_ROOT/root/pihole-admin-password"
  [ "$(cat "$pw")" = storedpassword ] || fail "password file holds the stored password"
  ! last_byte_is_newline "$pw" || fail "password file has no trailing newline"
  cmp -s "$pw" "$STATE/secrets/pihole_webpassword" || fail "secret holds exactly the password file"
}

test_setup_strips_old_newline() {
  new_state
  mkdir -p "$PIHOLE_ROOT/root"
  echo oldpassword >"$PIHOLE_ROOT/root/pihole-admin-password"
  echo oldpassword >"$STATE/secrets/pihole_webpassword"
  run_setup >/dev/null 2>&1 || fail "setup exits 0"
  [ "$(cat "$PIHOLE_ROOT/root/pihole-admin-password")" = oldpassword ] || fail "existing password kept"
  [ ! -e "$STATE/parameter-reads" ] || fail "an existing password is not read again"
  ! last_byte_is_newline "$PIHOLE_ROOT/root/pihole-admin-password" || fail "trailing newline stripped from the file"
  ! last_byte_is_newline "$STATE/secrets/pihole_webpassword" || fail "secret replaced without the newline"
}

# Without a stored password, setup changes nothing: a running Pi-hole stays on.
test_setup_no_password() {
  new_state
  run_setup >/dev/null 2>&1 || fail "first setup exits 0"
  rm "$PIHOLE_ROOT/root/pihole-admin-password" "$STATE/parameters/_vpn_pihole_admin_password"
  err="$(run_setup 2>&1 >/dev/null)"; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 without a stored password (got $rc)"
  grep -q '^WARNING:.*/vpn/pihole_admin_password' <<<"$err" || fail "setup names the missing parameter ($err)"
  mode_is pihole || fail "a running Pi-hole stays on without a stored password"
  [ ! -e "$PIHOLE_ROOT/root/pihole-admin-password" ] || fail "no password file is written"
}

test_setup_needs_dnsdist() {
  new_state
  rm "$STATE/dig/127.0.0.1:5300_example.com"
  err="$(run_setup 2>&1 >/dev/null)"; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 when dnsdist does not answer (got $rc)"
  grep -q "run ops.sh dns install first" <<<"$err" || fail "setup tells the owner to run ops.sh dns install"
  for f in usr/local/sbin/pihole-ctl etc/containers/systemd/pihole.container etc/systemd/system/dns-fallback.service; do
    [ ! -e "$PIHOLE_ROOT/$f" ] || fail "setup installs no $f without dnsdist"
  done
  if enabled dns-fallback || active dns-fallback; then fail "setup does not start dns-fallback"; fi
}

INTERIM=etc/unbound/conf.d/vpn-interim.conf

# A fresh VM (no pihole-ctl, no dnsdist): VPN clients resolve through Unbound on
# 10.66.66.1 until ops.sh pihole install.
test_setup_fresh_vm_interim_unbound() {
  new_state
  rm "$STATE/dig/127.0.0.1:5300_example.com"
  run_setup >/dev/null 2>&1; rc=$?
  [ "$rc" = 1 ] || fail "setup still exits 1 on a fresh VM (got $rc)"
  f="$PIHOLE_ROOT/$INTERIM"
  [ -f "$f" ] || fail "fresh VM gets the interim Unbound config"
  [ "$(grep -c 'interface:' "$f")" = 1 ] || fail "interim config has exactly one interface"
  grep -qx '    interface: 10.66.66.1@53' "$f" || fail "interim Unbound listens on 10.66.66.1:53 only"
  [ "$(grep -c 'access-control:' "$f")" = 1 ] || fail "interim config has exactly one access-control"
  grep -qx '    access-control: 10.66.66.0/24 allow' "$f" || fail "interim Unbound answers the VPN subnet only"
  grep -qx '    ip-freebind: yes' "$f" || fail "interim Unbound starts before wg0 is up"
  grep -q 'unbound' "$STATE/dnf-calls" || fail "fresh VM installs unbound"
  enabled unbound || fail "unbound is enabled (survives a reboot)"
  active unbound || fail "unbound is running"
  has_runtime "$ACCEPT_DNS" || fail "wg zone accepts DNS now"
  grep -Fxq -- "$ACCEPT_DNS" "$STATE/fw-perm" || fail "wg zone accepts DNS after a reload"
  run_setup >/dev/null 2>&1
  [ "$(grep -Fxc -- "$ACCEPT_DNS" "$STATE/fw-perm")" = 1 ] || fail "a rerun adds no second dns accept rule"
}

# Pi-hole installed but dnsdist down: never start a second listener on 10.66.66.1:53.
test_setup_no_interim_once_installed() {
  new_state
  run_setup >/dev/null 2>&1 || fail "first setup exits 0"
  rm "$STATE/dig/127.0.0.1:5300_example.com"
  run_setup >/dev/null 2>&1; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 when dnsdist stops (got $rc)"
  [ ! -e "$PIHOLE_ROOT/$INTERIM" ] || fail "no interim Unbound once Pi-hole is installed"
}

# ops.sh pihole install on a VM that had the interim listener removes it, after
# the fallback's forward rules take over VPN DNS.
test_setup_removes_interim() {
  new_state
  rm "$STATE/dig/127.0.0.1:5300_example.com"
  run_setup >/dev/null 2>&1
  [ -f "$PIHOLE_ROOT/$INTERIM" ] || fail "precondition: interim config present"
  echo "93.184.216.34" >"$STATE/dig/127.0.0.1:5300_example.com"
  : >"$STATE/systemctl-calls"
  run_setup >/dev/null 2>&1 || fail "setup exits 0 once dnsdist answers"
  [ ! -e "$PIHOLE_ROOT/$INTERIM" ] || fail "pihole install removes the interim config"
  fb=$(grep -nx 'enable --now dns-fallback.service' "$STATE/systemctl-calls" | head -1 | cut -d: -f1)
  rs=$(grep -nx 'restart unbound.service' "$STATE/systemctl-calls" | head -1 | cut -d: -f1)
  [ -n "$fb" ] || fail "setup starts dns-fallback"
  [ -n "$rs" ] && [ "$rs" -gt "$fb" ] || fail "unbound restarts without the interim listener after dns-fallback is up"
  mode_is pihole || fail "mode is pihole after setup"
}

# The drop-in is gone but Unbound does not come back: VPN DNS stays on the fallback.
test_setup_interim_restart_fails() {
  new_state
  rm "$STATE/dig/127.0.0.1:5300_example.com"
  run_setup >/dev/null 2>&1
  echo "93.184.216.34" >"$STATE/dig/127.0.0.1:5300_example.com"
  touch "$STATE/unbound-broken"
  err="$(run_setup 2>&1 >/dev/null)"; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 when unbound does not restart (got $rc)"
  grep -q "WARNING: unbound restart failed; DNS is forwarded to dnsdist" <<<"$err" || fail "setup prints the unbound warning"
  active dns-fallback || fail "dns-fallback carries VPN DNS after a failed unbound restart"
}

# The interim setup fails: the bootstrap log says VPN clients have no DNS.
test_setup_interim_fails() {
  new_state
  rm "$STATE/dig/127.0.0.1:5300_example.com"
  touch "$STATE/unbound-broken"
  err="$(run_setup 2>&1 >/dev/null)"; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 when the interim Unbound fails (got $rc)"
  grep -q "WARNING: interim Unbound failed; VPN clients have no DNS" <<<"$err" || fail "setup prints the interim warning"
}

test_no_cloudflare_in_changed_files() {
  local f
  for f in pihole/pihole.container pihole/pihole-ctl.sh pihole/dns-fallback.service pihole/setup.sh cloud-init.yaml.tftpl; do
    if grep -Eq '1\.1\.1\.1|1\.0\.0\.1' "$here/../$f"; then fail "$f mentions 1.1.1.1"; fi
  done
}

test_setup_adds_hagezi() {
  new_state
  run_setup >/dev/null 2>&1 || fail "setup exits 0"
  grep -q "INSERT OR IGNORE INTO adlist .*https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/pro.txt" \
    "$STATE/podman-exec" || fail "setup adds HaGeZi Multi Pro ($(cat "$STATE/podman-exec"))"
  [ "$(grep -cx 'pihole -g' "$STATE/podman-exec")" = 1 ] || fail "gravity runs after the list is added"
  run_setup >/dev/null 2>&1 || fail "second setup exits 0"
  [ "$(grep -cx 'pihole -g' "$STATE/podman-exec")" = 1 ] || fail "gravity does not run again when the list exists"
}

test_setup_gravity_fails() {
  new_state
  touch "$STATE/gravity-fails"
  err="$(run_setup 2>&1 >/dev/null)"; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 when gravity fails (got $rc)"
  grep -q '^WARNING:.*gravity' <<<"$err" || fail "a failed gravity run prints WARNING ($err)"
  mode_is pihole || fail "Pi-hole stays on when gravity fails"
}

test_setup_idempotent() {
  new_state
  run_setup >/dev/null 2>&1 || fail "first setup exits 0"
  run_setup >/dev/null 2>&1 || fail "second setup exits 0"
  [ "$(grep -Fxc -- "$ACCEPT_DNS" "$STATE/fw-perm")" = 1 ] || fail "exactly one dns accept rule"
  [ "$(grep -Fxc -- "$ACCEPT_HTTP" "$STATE/fw-perm")" = 1 ] || fail "exactly one http accept rule"
  mode_is pihole || fail "mode is pihole after setup"
}

# The CMS server's admin panel: one port of one address, ahead of the reject of 10.0.0.0/16.
test_setup_opens_cms() {
  new_state
  ctl off >/dev/null || fail "off exits 0"
  run_setup >/dev/null 2>&1 || fail "setup exits 0 when left off"
  run_setup >/dev/null 2>&1 || fail "second setup exits 0"
  for f in fw-perm-wg-out fw-runtime-wg-out; do
    [ "$(cat "$STATE/$f" 2>/dev/null)" = "$ACCEPT_CMS" ] || fail "$f has the CMS rule once and nothing else ($(cat "$STATE/$f"))"
  done
  masked pihole || fail "Pi-hole is still off"
}

test_cms_names() {
  local h
  for h in cms cms.dev cms.stage; do
    grep -Eq "^Environment=\"FTLCONF_dns_hosts=(.*;)?10\.0\.1\.10 $h\.ashutosh-pandey\.com(;.*)?\"$" "$here/pihole.container" || fail "Pi-hole answers $h with the private address"
  done
}

for t in test_off_then_check test_reload_drops_rules test_on_failure_reverts \
  test_on_no_answer_reverts test_on_success test_fallback_dnsdist_silent test_neither_fails test_setup_pull_fails test_setup_keeps_off \
  test_setup_restores_rules_after_reload test_setup_reload_fails test_setup_password_has_no_newline \
  test_setup_strips_old_newline test_setup_no_password test_setup_needs_dnsdist test_setup_fresh_vm_interim_unbound \
  test_setup_no_interim_once_installed test_setup_removes_interim test_setup_interim_restart_fails \
  test_setup_interim_fails test_no_cloudflare_in_changed_files test_setup_idempotent \
  test_setup_adds_hagezi test_setup_gravity_fails test_setup_opens_cms test_cms_names; do
  "$t"
  echo "ok $t"
done

echo ok
