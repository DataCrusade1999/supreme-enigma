#!/usr/bin/env bash
# Test for dns-ctl.sh and setup.sh. Runs them against stubs of systemctl, firewall-cmd, dig,
# openssl, ss, chown and chgrp, with DNS_ROOT pointing into a temp directory, so
# it touches nothing outside it. The stub dir goes first on PATH because Git Bash
# ships a real openssl.
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT

fail() { echo "FAIL: $1" >&2; exit 1; }

bin="$dir/bin"
mkdir -p "$bin"

# systemctl: records every call, and is-active reads $STATE/active/<unit>.
cat >"$bin/systemctl" <<'EOF'
#!/usr/bin/env bash
echo "$*" >>"$STATE/systemctl-calls"
args=()
for a in "$@"; do
  case "$a" in
    --quiet | --no-pager) ;;
    *) args+=("$a") ;;
  esac
done
u="${args[1]:-}"
u="${u%.service}"
case "${args[0]:-}" in
  is-active) [ -e "$STATE/active/$u" ] && { echo active; exit 0; }; echo inactive; exit 3 ;;
  restart | start)
    for x in "${args[@]:1}"; do
      x="${x%.service}"
      [ -e "$STATE/fails/$x" ] && exit 1
      touch "$STATE/active/$x"
    done
    exit 0 ;;
  stop | daemon-reload) exit 0 ;;
  enable) for x in "${args[@]:1}"; do touch "$STATE/enabled/${x%.service}"; done; exit 0 ;;
  *) echo "systemctl stub: unsupported ${args[0]:-}" >&2; exit 2 ;;
esac
EOF

# firewall-cmd: records every call. wg rich rules and public ports are files
# (fw-runtime/fw-perm, fw-public-runtime/fw-public-perm); --reload copies the
# permanent sets over the runtime ones, and fails when $STATE/reload-fails exists.
cat >"$bin/firewall-cmd" <<'EOF'
#!/usr/bin/env bash
S="$STATE"
echo "$*" >>"$S/fw-calls"
zone=""; perm=0; action=""; rule=""
for a in "$@"; do
  case "$a" in
    --zone=*) zone="${a#--zone=}" ;;
    --permanent) perm=1 ;;
    --reload) action=reload ;;
    --add-rich-rule=*) action=add; rule="${a#*=}" ;;
    --remove-rich-rule=*) action=remove; rule="${a#*=}" ;;
    --query-rich-rule=*) action=query; rule="${a#*=}" ;;
    --add-port=*) action=add; rule="${a#*=}" ;;
    --query-port=*) action=query; rule="${a#*=}" ;;
    *) echo "firewall-cmd stub: unexpected $a" >&2; exit 2 ;;
  esac
done
touch "$S/fw-runtime" "$S/fw-perm" "$S/fw-public-runtime" "$S/fw-public-perm"
if [ "$action" = reload ]; then
  if [ -e "$S/reload-fails" ]; then echo "reload failed" >&2; exit 1; fi
  cp "$S/fw-perm" "$S/fw-runtime"; cp "$S/fw-public-perm" "$S/fw-public-runtime"
  echo success; exit 0
fi
case "$zone" in
  wg) f="$S/fw-runtime"; [ "$perm" = 1 ] && f="$S/fw-perm" ;;
  public) f="$S/fw-public-runtime"; [ "$perm" = 1 ] && f="$S/fw-public-perm" ;;
  *) echo "firewall-cmd stub: zone must be wg or public" >&2; exit 2 ;;
esac
case "$action" in
  add) printf '%s\n' "$rule" >>"$f"; echo success ;;
  remove) grep -vFx -- "$rule" "$f" >"$f.tmp"; mv "$f.tmp" "$f"; echo success ;;
  query) if grep -Fxq -- "$rule" "$f"; then echo yes; else echo no; exit 1; fi ;;
  *) exit 2 ;;
esac
EOF

# dig: answers come from $STATE/dig/<server>_<port>_<domain>.
cat >"$bin/dig" <<'EOF'
#!/usr/bin/env bash
server=""; port=53; domain=""
while [ $# -gt 0 ]; do
  case "$1" in
    @*) server="${1#@}" ;;
    -p) port="$2"; shift ;;
    +*) ;;
    *) domain="$1" ;;
  esac
  shift
done
f="$STATE/dig/${server}_${port}_${domain}"
if [ -f "$f" ]; then cat "$f"; exit 0; fi
echo ";; connection timed out; no servers could be reached"
exit 9
EOF

# openssl: "x509 -noout -in F -checkend N", "-enddate" and "s_client". The certificate
# is "expired" or "soon" (under 14 days) when $STATE/cert-expired or cert-soon exists.
# s_client records its arguments and fails when $STATE/tls-fails exists.
cat >"$bin/openssl" <<'EOF'
#!/usr/bin/env bash
if [ "$1" = s_client ]; then
  echo "$*" >>"$STATE/s_client-calls"
  [ -e "$STATE/tls-fails" ] && exit 1
  exit 0
fi
[ "$1" = x509 ] || { echo "openssl stub: unsupported $1" >&2; exit 2; }
shift
check=""; enddate=0
while [ $# -gt 0 ]; do
  case "$1" in
    -checkend) check="$2"; shift ;;
    -enddate) enddate=1 ;;
  esac
  shift
done
if [ "$enddate" = 1 ]; then echo "notAfter=Dec 16 12:00:00 2026 GMT"; exit 0; fi
if [ "$check" = 0 ] && [ -e "$STATE/cert-expired" ]; then exit 1; fi
if [ "$check" != 0 ] && { [ -e "$STATE/cert-expired" ] || [ -e "$STATE/cert-soon" ]; }; then exit 1; fi
exit 0
EOF

# ss: prints $STATE/ss.
cat >"$bin/ss" <<'EOF'
#!/usr/bin/env bash
cat "$STATE/ss" 2>/dev/null
exit 0
EOF

# chown and chgrp: the dnsdist group does not exist here.
for c in chown chgrp; do
  cat >"$bin/$c" <<'EOF'
#!/usr/bin/env bash
[ -e "$STATE/chown-fails" ] && exit 1
exit 0
EOF
done

# Setup stubs. dnf and restorecon fail when a flag file exists; sleep returns at once.
cat >"$bin/dnf" <<'EOF'
#!/usr/bin/env bash
echo "$*" >>"$STATE/dnf-calls"
[ -e "$STATE/dnf-fails" ] && exit 1
exit 0
EOF
cat >"$bin/semanage" <<'EOF'
#!/usr/bin/env bash
echo "$*" >>"$STATE/semanage-calls"
[ -e "$STATE/semanage-fails" ] && exit 1
exit 0
EOF
printf '#!/usr/bin/env bash\nexit 0\n' >"$bin/sleep"
cat >"$bin/restorecon" <<'EOF'
#!/usr/bin/env bash
[ -e "$STATE/restorecon-fails" ] && exit 1
exit 0
EOF

# install: Git Bash's real one fails to chmod directories on NTFS. Handles -d,
# -D and -m only, which is all setup.sh uses.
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
EOF

# lego: the binary setup.sh installs from the tarball. Records its arguments and
# writes a certificate and key under --path, as "lego run" does; fails when
# $STATE/lego-fails exists.
legosrc="$dir/legosrc"
mkdir -p "$legosrc"
cat >"$legosrc/lego" <<'EOF'
#!/usr/bin/env bash
echo "$* DESEC_TOKEN=${DESEC_TOKEN:-} DESEC_PROPAGATION_TIMEOUT=${DESEC_PROPAGATION_TIMEOUT:-}" >>"$STATE/lego-calls"
[ -e "$STATE/lego-fails" ] && exit 1
path=""
while [ $# -gt 0 ]; do
  if [ "$1" = --path ]; then path="$2"; shift; fi
  shift
done
mkdir -p "$path/certificates"
echo CERT >"$path/certificates/_.dns.ashutosh-pandey.com.crt"
echo KEY >"$path/certificates/_.dns.ashutosh-pandey.com.key"
EOF
chmod +x "$legosrc/lego"

# curl: writes a tarball holding the lego stub to the -o path.
cat >"$bin/curl" <<EOF
#!/usr/bin/env bash
echo "\$*" >>"\$STATE/curl-calls"
out=""
while [ \$# -gt 0 ]; do
  if [ "\$1" = -o ]; then out="\$2"; shift; fi
  shift
done
tar -czf "\$out" -C "$legosrc" lego
EOF

# sha256sum: "-c -" reads "<sum>  <file>" from stdin and fails when
# $STATE/bad-checksum exists.
cat >"$bin/sha256sum" <<'EOF'
#!/usr/bin/env bash
cat >>"$STATE/sha256sum-input"
if [ -e "$STATE/bad-checksum" ]; then echo "FAILED" >&2; exit 1; fi
exit 0
EOF
# runuser: stands in for the agent's Python reading Parameter Store. The last
# argument is the parameter's name; $STATE/parameters/<name> holds its value.
cat >"$bin/runuser" <<'EOF'
#!/usr/bin/env bash
name="${!#}"
echo "$name" >>"$STATE/parameter-reads"
cat "$STATE/parameters/${name//\//_}" 2>/dev/null || { echo "ParameterNotFound" >&2; exit 1; }
EOF
chmod +x "$bin"/*
export PATH="$bin:$PATH"

IP1=203.0.113.7
IP2=203.0.113.8
rule_for() { printf 'rule family="ipv4" destination address="%s" forward-port port="853" protocol="tcp" to-port="853"' "$1"; }

# Git Bash on NTFS ignores chmod, so mode assertions run only where it is honoured.
probe="$dir/modeprobe"; : >"$probe"; chmod 0640 "$probe"
modes_work=0; [ "$(stat -c %a "$probe")" = 640 ] && modes_work=1
mode_is() { [ "$modes_work" = 0 ] || [ "$(stat -c %a "$1")" = "$2" ]; }

n=0
new_state() {
  n=$((n + 1))
  STATE="$dir/state$n"
  export STATE
  mkdir -p "$STATE"/{active,enabled,fails,dig}
  export DNS_ROOT="$STATE/root"
  mkdir -p "$DNS_ROOT/etc/dnsdist/tls" "$DNS_ROOT/var/lib/lego/certificates"
}

ctl() { bash "$here/dns-ctl.sh" "$@"; }
has_fw() { grep -Fxq -- "$2" "$STATE/fw-$1"; }
label_file() { echo "$DNS_ROOT/etc/dnsdist/label"; }

# A healthy host: both units active, both resolvers answer, a cert is installed,
# the redirect rule for $IP1 is set and dnsdist holds :853.
healthy() {
  new_state
  touch "$STATE/active/dnsdist" "$STATE/active/unbound"
  echo "93.184.216.34" >"$STATE/dig/127.0.0.1_5300_example.com"
  echo "93.184.216.34" >"$STATE/dig/127.0.0.1_5335_example.com"
  echo cert >"$DNS_ROOT/etc/dnsdist/tls/cert.pem"
  echo key >"$DNS_ROOT/etc/dnsdist/tls/key.pem"
  echo 'LISTEN 0 4096 0.0.0.0:853 0.0.0.0:* users:(("dnsdist",pid=1,fd=7))' >"$STATE/ss"
  ctl hostname >/dev/null || fail "healthy: hostname exits 0"
  ctl set-public-ip "$IP1" >/dev/null || fail "healthy: set-public-ip exits 0"
}

test_hostname_creates_label() {
  new_state
  out="$(ctl hostname)" || fail "hostname exits 0"
  label="${out%.dns.ashutosh-pandey.com}"
  [[ "$label" =~ ^[a-z0-9]{16,}$ ]] || fail "label matches ^[a-z0-9]{16,}\$ (got $out)"
  [ "$out" = "$label.dns.ashutosh-pandey.com" ] || fail "hostname ends in .dns.ashutosh-pandey.com (got $out)"
  mode_is "$(label_file)" 640 || fail "label file mode is 640"
}

test_hostname_chown_fails() {
  new_state
  touch "$STATE/chown-fails"
  out="$(ctl hostname 2>/dev/null)"; rc=$?
  [ "$rc" != 0 ] || fail "hostname exits non-zero when chown fails"
  [ -z "$out" ] || fail "hostname prints nothing when chown fails (got $out)"
  [ ! -e "$(label_file)" ] || fail "a half-written label is removed"
  rm "$STATE/chown-fails"
  out="$(ctl hostname)" || fail "hostname recovers once chown works"
  [[ "$out" =~ ^[a-z0-9]{16,}\.dns\.ashutosh-pandey\.com$ ]] || fail "hostname valid after recovery (got $out)"
}

test_hostname_empty_label_file() {
  new_state
  : >"$(label_file)"
  out="$(ctl hostname)" || fail "hostname exits 0 with an empty label file"
  [[ "$out" =~ ^[a-z0-9]{16,}\.dns\.ashutosh-pandey\.com$ ]] || fail "empty label file is regenerated (got $out)"
}

test_hostname_stable() {
  new_state
  a="$(ctl hostname)"; b="$(ctl hostname)"
  [ -n "$a" ] && [ "$a" = "$b" ] || fail "hostname twice prints the same value ($a vs $b)"
}

test_rotate() {
  new_state
  a="$(ctl hostname)"
  out="$(ctl rotate)" || fail "rotate exits 0"
  [[ "$out" =~ ^[a-z0-9]{16,}\.dns\.ashutosh-pandey\.com$ ]] || fail "rotate prints the new hostname (got $out)"
  [ "$out" != "$a" ] || fail "rotate changes the label"
  [ "$(ctl hostname)" = "$out" ] || fail "rotate stores the new label"
  grep -Fxq "restart dnsdist" "$STATE/systemctl-calls" || fail "rotate restarts dnsdist"
  grep -Fxq "start dns-stats.service" "$STATE/systemctl-calls" || fail "rotate starts dns-stats.service"
  mode_is "$(label_file)" 640 || fail "label file mode is 640 after rotate"
}

# An old agent without dns_stats.py: the stats service fails to start, and
# rotate still succeeds and prints the new hostname.
test_rotate_stats_fails() {
  new_state
  ctl hostname >/dev/null
  touch "$STATE/fails/dns-stats"
  out="$(ctl rotate 2>"$STATE/rotate-err")"; rc=$?
  [ "$rc" = 0 ] || fail "rotate exits 0 when dns-stats.service fails (got $rc)"
  [[ "$out" =~ ^[a-z0-9]{16,}\.dns\.ashutosh-pandey\.com$ ]] || fail "rotate prints the new hostname when dns-stats fails (got $out)"
  grep -q '^WARN: ' "$STATE/rotate-err" || fail "rotate warns on stderr when dns-stats fails ($(cat "$STATE/rotate-err"))"
}

test_set_public_ip_replaces() {
  new_state
  ctl set-public-ip "$IP1" >/dev/null || fail "set-public-ip .7 exits 0"
  ctl set-public-ip "$IP2" >/dev/null || fail "set-public-ip .8 exits 0"
  for w in runtime perm; do
    has_fw "$w" "$(rule_for "$IP2")" || fail "$w redirect rule for .8 present"
    if has_fw "$w" "$(rule_for "$IP1")"; then fail "$w redirect rule for .7 removed"; fi
    [ "$(wc -l <"$STATE/fw-$w")" -eq 1 ] || fail "exactly one $w rule"
  done
  [ "$(cat "$DNS_ROOT/etc/dnsdist/public-ip")" = "$IP2" ] || fail "public-ip file holds .8"
}

test_set_public_ip_bad_input() {
  new_state
  ctl set-public-ip "$IP1" >/dev/null || fail "set-public-ip exits 0"
  ctl set-public-ip not-an-ip >/dev/null 2>&1; rc=$?
  [ "$rc" = 2 ] || fail "set-public-ip not-an-ip exits 2 (got $rc)"
  ctl set-public-ip 999.1.1.1 >/dev/null 2>&1; rc=$?
  [ "$rc" = 2 ] || fail "set-public-ip 999.1.1.1 exits 2 (got $rc)"
  has_fw runtime "$(rule_for "$IP1")" || fail "bad input leaves the runtime rule"
  has_fw perm "$(rule_for "$IP1")" || fail "bad input leaves the permanent rule"
  [ "$(cat "$DNS_ROOT/etc/dnsdist/public-ip")" = "$IP1" ] || fail "bad input leaves the stored IP"
}

test_check_healthy() {
  healthy
  out="$(ctl check)"; rc=$?
  [ "$rc" = 0 ] || fail "check exits 0 when healthy (got $rc: $out)"
  if grep -qE '^(WARN|FAIL)' <<<"$out"; then fail "healthy check has no WARN or FAIL ($out)"; fi
}

test_check_cert_soon() {
  healthy
  touch "$STATE/cert-soon"
  out="$(ctl check)"; rc=$?
  [ "$rc" = 0 ] || fail "check exits 0 with a cert under 14 days (got $rc)"
  grep -Eq '^WARN .*(expires|not after).*Dec 16 12:00:00 2026 GMT' <<<"$out" || fail "check prints a WARN naming the expiry ($out)"
}

test_check_cert_expired() {
  healthy
  touch "$STATE/cert-expired"
  out="$(ctl check)"; rc=$?
  [ "$rc" = 1 ] || fail "check exits 1 with an expired cert (got $rc)"
  grep -q '^FAIL .*expired' <<<"$out" || fail "check prints FAIL expired ($out)"
}

test_check_cert_missing() {
  healthy
  rm "$DNS_ROOT/etc/dnsdist/tls/cert.pem"
  out="$(ctl check)"; rc=$?
  [ "$rc" = 1 ] || fail "check exits 1 with no cert (got $rc)"
  grep -q '^FAIL .*certificate' <<<"$out" || fail "check prints FAIL for the missing certificate ($out)"
}

test_check_dnsdist_inactive() {
  healthy
  rm "$STATE/active/dnsdist"
  out="$(ctl check)"; rc=$?
  [ "$rc" = 1 ] || fail "check exits 1 with dnsdist inactive (got $rc)"
  grep -qx 'FAIL dnsdist: inactive' <<<"$out" || fail "check prints FAIL dnsdist: inactive ($out)"
}

test_check_unbound_inactive() {
  healthy
  rm "$STATE/active/unbound"
  out="$(ctl check)"; rc=$?
  [ "$rc" = 1 ] || fail "check exits 1 with unbound inactive (got $rc)"
  grep -qx 'FAIL unbound: inactive' <<<"$out" || fail "check prints FAIL unbound: inactive ($out)"
}

test_check_no_answer() {
  healthy
  rm "$STATE/dig/127.0.0.1_5335_example.com"
  out="$(ctl check)"; rc=$?
  [ "$rc" = 1 ] || fail "check exits 1 when unbound does not answer (got $rc)"
  grep -q '^FAIL .*5335' <<<"$out" || fail "check names port 5335 ($out)"
}

test_check_no_redirect_rule() {
  healthy
  : >"$STATE/fw-runtime"
  out="$(ctl check)"; rc=$?
  [ "$rc" = 1 ] || fail "check exits 1 with no redirect rule (got $rc)"
  grep -q '^FAIL .*redirect' <<<"$out" || fail "check prints FAIL for the redirect rule ($out)"
}

test_check_tls_handshake() {
  healthy
  ctl check >/dev/null || fail "check exits 0 when healthy"
  call="$(cat "$STATE/s_client-calls")"
  grep -Fq -- "-connect 127.0.0.1:853 -servername $(cat "$(label_file)").dns.ashutosh-pandey.com -tls1_3" <<<"$call" ||
    fail "check runs s_client against 127.0.0.1:853 with the hostname and TLS 1.3 ($call)"
  touch "$STATE/tls-fails"
  out="$(ctl check)"; rc=$?
  [ "$rc" = 1 ] || fail "check exits 1 when the TLS handshake fails (got $rc)"
  grep -q '^FAIL .*TLS 1.3 handshake' <<<"$out" || fail "check prints FAIL for the handshake ($out)"
}

test_check_other_listener() {
  healthy
  echo 'LISTEN 0 128 0.0.0.0:853 0.0.0.0:* users:(("sshd",pid=2,fd=3))' >"$STATE/ss"
  out="$(ctl check)"; rc=$?
  [ "$rc" = 1 ] || fail "check exits 1 when another process holds :853 (got $rc)"
  grep -q '^FAIL .*853' <<<"$out" || fail "check prints FAIL for :853 ($out)"
}

test_status() {
  healthy
  ctl hostname >/dev/null
  out="$(ctl status)"; rc=$?
  [ "$rc" = 0 ] || fail "status exits 0 when healthy (got $rc)"
  grep -Eq '^hostname: [a-z0-9]{16,}\.dns\.ashutosh-pandey\.com$' <<<"$out" || fail "status prints the hostname ($out)"
  grep -qx 'tls not after: Dec 16 12:00:00 2026 GMT' <<<"$out" || fail "status prints the expiry ($out)"
  grep -Eq '^last renewal: [0-9]{4}-[0-9]{2}-[0-9]{2}$' <<<"$out" || fail "status prints the renewal date ($out)"
  grep -q '^OK dnsdist' <<<"$out" || fail "status prints the check lines ($out)"
}

test_status_no_cert() {
  new_state
  out="$(ctl status 2>&1)"
  grep -qx 'tls not after: none' <<<"$out" || fail "status prints none for the expiry ($out)"
  grep -qx 'last renewal: none' <<<"$out" || fail "status prints none for the renewal ($out)"
}

test_cert_installed() {
  new_state
  echo CERT >"$DNS_ROOT/var/lib/lego/certificates/_.dns.ashutosh-pandey.com.crt"
  echo KEY >"$DNS_ROOT/var/lib/lego/certificates/_.dns.ashutosh-pandey.com.key"
  ctl cert-installed >/dev/null || fail "cert-installed exits 0"
  [ "$(cat "$DNS_ROOT/etc/dnsdist/tls/cert.pem")" = CERT ] || fail "cert.pem holds the lego certificate"
  [ "$(cat "$DNS_ROOT/etc/dnsdist/tls/key.pem")" = KEY ] || fail "key.pem holds the lego key"
  mode_is "$DNS_ROOT/etc/dnsdist/tls/key.pem" 640 || fail "key.pem mode is 640"
  grep -Fxq "restart dnsdist" "$STATE/systemctl-calls" || fail "cert-installed restarts dnsdist"
}

# The probe's EDNS0 option sends its queries to the public pool ahead of the rule
# that counts dot-queries and records the source. test_probe.py checks probe.py
# uses the same code.
test_dnsdist_skips_probe_queries() {
  conf="$here/dnsdist.conf"
  probe_line="$(grep -n 'EDNSOptionRule(65053) }), PoolAction("public"))' "$conf" | cut -d: -f1)"
  count_line="$(grep -n 'incMetric("dot-queries")' "$conf" | cut -d: -f1)"
  [ -n "$probe_line" ] || fail "dnsdist.conf sends EDNS option 65053 on 853 to the public pool"
  grep -q 'AndRule({ DSTPortRule(853), EDNSOptionRule(65053) })' "$conf" || fail "the probe rule is limited to port 853"
  [ "$probe_line" -lt "$count_line" ] || fail "the probe rule comes before the dot-queries counter"
}

test_usage() {
  new_state
  ctl bogus >/dev/null 2>&1; rc=$?
  [ "$rc" = 2 ] || fail "unknown subcommand exits 2 (got $rc)"
}

# Setup runs against a bare root: no /etc/dnsdist yet. Both resolvers answer and
# dnsdist holds :853, so the closing check passes once setup has done its work.
TOKEN=desectoken123
new_setup_state() {
  new_state
  rm -rf "$DNS_ROOT"
  mkdir -p "$DNS_ROOT"
  echo "93.184.216.34" >"$STATE/dig/127.0.0.1_5300_example.com"
  echo "93.184.216.34" >"$STATE/dig/127.0.0.1_5335_example.com"
  echo 'LISTEN 0 4096 0.0.0.0:853 0.0.0.0:* users:(("dnsdist",pid=1,fd=7))' >"$STATE/ss"
}
# setup <token>: run setup.sh with that value in Parameter Store, or none if empty.
setup() {
  mkdir -p "$STATE/parameters"
  rm -f "$STATE/parameters/_vpn_desec_token"
  [ -z "$1" ] || printf '%s' "$1" >"$STATE/parameters/_vpn_desec_token"
  bash "$here/setup.sh" "$here" "$IP1" </dev/null
}
env_file() { echo "$DNS_ROOT/etc/lego/env"; }

test_setup_token() {
  new_setup_state
  setup "$TOKEN" >/dev/null 2>&1 || fail "setup with a token exits 0"
  grep -qx "DESEC_TOKEN=$TOKEN" "$(env_file)" || fail "env file holds DESEC_TOKEN=<token>"
  mode_is "$(env_file)" 600 || fail "env file mode is 600"
  before="$(cat "$(env_file)")"
  setup "" >/dev/null 2>&1 || fail "second setup without the parameter exits 0"
  [ "$(cat "$(env_file)")" = "$before" ] || fail "second setup leaves the env file unchanged"
  [ "$(grep -c . "$STATE/parameter-reads")" = 1 ] || fail "a stored token is not read again"
  [ -s "$DNS_ROOT/usr/local/sbin/read-secret" ] || fail "read-secret is installed for the Pi-hole setup"
}

test_setup_no_token() {
  new_setup_state
  err="$(setup "" 2>&1 >/dev/null)"; rc=$?
  [ "$rc" = 1 ] || fail "setup with no token exits 1 (got $rc)"
  grep -q '^WARNING:.*/vpn/desec_token' <<<"$err" || fail "setup with no token names the parameter ($err)"
  [ ! -e "$DNS_ROOT/etc/dnsdist" ] || fail "setup with no token installs nothing under /etc/dnsdist"
  [ ! -e "$(env_file)" ] || fail "setup with no token writes no env file"
}

test_setup_selinux_port() {
  new_setup_state
  setup "$TOKEN" >/dev/null 2>&1 || fail "setup exits 0"
  for p in tcp udp; do
    grep -Fxq "port -a -t dns_port_t -p $p 5335" "$STATE/semanage-calls" ||
      fail "setup labels $p 5335 as dns_port_t ($(cat "$STATE/semanage-calls"))"
  done
  new_setup_state
  touch "$STATE/semanage-fails"
  err="$(setup "$TOKEN" 2>&1 >/dev/null)"; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 when the port label fails (got $rc)"
  grep -q '^WARNING:' <<<"$err" || fail "a failed port label prints WARNING ($err)"
}

test_unbound_conf_no_trust_anchor() {
  # The distro's unbound.conf declares the anchor; a second declaration stops Unbound.
  if grep -Eq '^[[:space:]]*auto-trust-anchor-file:' "$here/unbound.conf"; then
    fail "unbound.conf does not declare auto-trust-anchor-file"
  fi
}

test_setup_enables_epel() {
  new_setup_state
  setup "$TOKEN" >/dev/null 2>&1 || fail "setup exits 0"
  calls="$(cat "$STATE/dnf-calls")"
  en="$(grep -n -x 'config-manager --set-enabled ol9_developer_EPEL' <<<"$calls" | cut -d: -f1)"
  inst="$(grep -n 'install -y dnsdist' <<<"$calls" | cut -d: -f1)"
  [ -n "$en" ] || fail "setup enables ol9_developer_EPEL ($calls)"
  [ -n "$inst" ] && [ "$en" -lt "$inst" ] || fail "EPEL is enabled before dnsdist is installed ($calls)"
}

test_setup_firewall() {
  new_setup_state
  setup "$TOKEN" >/dev/null 2>&1 || fail "setup exits 0"
  grep -Fxq 853/tcp "$STATE/fw-public-perm" || fail "public zone has 853/tcp permanently"
  grep -Fxq 853/tcp "$STATE/fw-public-runtime" || fail "public zone has 853/tcp after the reload"
  if grep -q -- '--add-service' "$STATE/fw-calls"; then fail "setup adds no service ($(cat "$STATE/fw-calls"))"; fi
  setup "" >/dev/null 2>&1 || fail "second setup exits 0"
  [ "$(grep -c . "$STATE/fw-public-perm")" = 1 ] || fail "853/tcp is added once"
}

test_setup_restarts_fallback() {
  new_setup_state
  touch "$STATE/active/dns-fallback"
  setup "$TOKEN" >/dev/null 2>&1 || fail "setup exits 0"
  grep -Fxq "restart dns-fallback.service" "$STATE/systemctl-calls" || fail "setup restarts an active dns-fallback"
  new_setup_state
  setup "$TOKEN" >/dev/null 2>&1 || fail "setup exits 0"
  if grep -q "restart dns-fallback" "$STATE/systemctl-calls"; then fail "setup leaves an inactive dns-fallback alone"; fi
}

test_setup_lego() {
  new_setup_state
  setup "$TOKEN" >/dev/null 2>&1 || fail "setup exits 0"
  [ "$(grep -c . "$STATE/lego-calls")" = 1 ] || fail "lego runs once on the first setup"
  call="$(cat "$STATE/lego-calls")"
  for want in "--dns desec" "--domains *.dns.ashutosh-pandey.com" "--key-type ec256" \
    "--path $DNS_ROOT/var/lib/lego" "DESEC_TOKEN=$TOKEN" "DESEC_PROPAGATION_TIMEOUT=600"; do
    grep -Fq -- "$want" <<<"$call" || fail "lego is called with $want ($call)"
  done
  # The resolver can hold a cached NXDOMAIN for the deSEC SOA's 300 s, past lego's 120 s default.
  grep -Fxq 'Environment=DESEC_PROPAGATION_TIMEOUT=600' "$DNS_ROOT/etc/systemd/system/lego-renew.service" ||
    fail "lego-renew.service waits 600 s for propagation"
  [ "$(cat "$DNS_ROOT/etc/dnsdist/tls/cert.pem")" = CERT ] || fail "the certificate is installed for dnsdist"
  [ -e "$STATE/enabled/lego-renew.timer" ] || fail "lego-renew.timer is enabled"
  setup "" >/dev/null 2>&1 || fail "second setup exits 0"
  [ "$(grep -c . "$STATE/lego-calls")" = 1 ] || fail "lego does not run when a certificate exists"
}

# A wrong token fails the first issuance: the env file this run wrote is removed,
# so the next install reads the token again.
test_setup_issuance_fails_forgets_new_token() {
  new_setup_state
  touch "$STATE/lego-fails"
  err="$(setup "$TOKEN" 2>&1 >/dev/null)"; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 when issuance fails (got $rc)"
  grep -q '^WARNING: certificate issuance failed' <<<"$err" || fail "setup prints the issuance WARNING ($err)"
  [ ! -e "$(env_file)" ] || fail "a token written by this run is removed when issuance fails"
}

# A token from an earlier run is kept when issuance fails.
test_setup_issuance_fails_keeps_old_token() {
  new_setup_state
  setup "$TOKEN" >/dev/null 2>&1 || fail "first setup exits 0"
  rm "$DNS_ROOT/var/lib/lego/certificates/_.dns.ashutosh-pandey.com.crt"
  touch "$STATE/lego-fails"
  setup "" >/dev/null 2>&1; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 when issuance fails (got $rc)"
  grep -qx "DESEC_TOKEN=$TOKEN" "$(env_file)" || fail "an existing env file is kept when issuance fails"
}

test_setup_bad_checksum() {
  new_setup_state
  touch "$STATE/bad-checksum"
  err="$(setup "$TOKEN" 2>&1 >/dev/null)"; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 on a wrong lego checksum (got $rc)"
  grep -q '^WARNING:.*checksum' <<<"$err" || fail "setup prints a checksum WARNING ($err)"
  [ ! -e "$DNS_ROOT/usr/local/bin/lego" ] || fail "lego is not installed on a wrong checksum"
  [ ! -e "$STATE/lego-calls" ] || fail "lego does not run on a wrong checksum"
  grep -q '^3bce4a80ae89416ce3f31dc661e2a6e3c1e98e2c96217091f20bee46a9647dcc  ' "$STATE/sha256sum-input" ||
    fail "the pinned sha256 is checked ($(cat "$STATE/sha256sum-input"))"
}

test_setup_public_ip() {
  new_setup_state
  setup "$TOKEN" >/dev/null 2>&1 || fail "setup exits 0"
  [ "$(cat "$DNS_ROOT/etc/dnsdist/public-ip")" = "$IP1" ] || fail "setup stores the public IP"
  has_fw perm "$(rule_for "$IP1")" || fail "setup sets the redirect rule for the public IP"
}

test_setup_files() {
  new_setup_state
  setup "$TOKEN" >/dev/null 2>&1 || fail "setup exits 0"
  for f in usr/local/sbin/dns-ctl usr/local/bin/lego etc/dnsdist/dnsdist.conf etc/unbound/conf.d/looper.conf \
    etc/systemd/system/dnsdist.service.d/override.conf etc/systemd/system/unbound.service.d/override.conf \
    etc/systemd/system/lego-renew.service etc/systemd/system/lego-renew.timer etc/dnsdist/api-key \
    etc/systemd/system/dns-stats.service etc/systemd/system/dns-stats.timer \
    etc/systemd/system/dnsdist-upgrade.service etc/systemd/system/dnsdist-upgrade.timer; do
    [ -s "$DNS_ROOT/$f" ] || fail "setup installs /$f"
  done
  mode_is "$DNS_ROOT/etc/dnsdist/api-key" 640 || fail "api-key mode is 640"
  key="$(cat "$DNS_ROOT/etc/dnsdist/api-key")"
  setup "" >/dev/null 2>&1 || fail "second setup exits 0"
  [ "$(cat "$DNS_ROOT/etc/dnsdist/api-key")" = "$key" ] || fail "second setup keeps the api key"
  [ -e "$STATE/enabled/dns-stats.timer" ] || fail "dns-stats.timer is enabled"
  [ -e "$STATE/active/dns-stats.timer" ] || fail "dns-stats.timer is started"
  [ -e "$STATE/enabled/dnsdist-upgrade.timer" ] || fail "dnsdist-upgrade.timer is enabled"
  [ -e "$STATE/active/dnsdist-upgrade.timer" ] || fail "dnsdist-upgrade.timer is started"
  for u in unbound dnsdist; do
    [ -e "$STATE/enabled/$u" ] || fail "$u is enabled"
    [ -e "$STATE/active/$u" ] || fail "$u is started"
  done
}

test_setup_reload_fails() {
  new_setup_state
  touch "$STATE/active/dns-fallback" "$STATE/reload-fails"
  err="$(setup "$TOKEN" 2>&1 >/dev/null)"; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 when the firewalld reload fails (got $rc)"
  grep -q '^WARNING: firewalld reload failed' <<<"$err" || fail "setup prints the reload WARNING ($err)"
  grep -Fxq "restart dns-fallback.service" "$STATE/systemctl-calls" || fail "setup restarts dns-fallback after a failed reload"
}

test_setup_unexpected_failure() {
  new_setup_state
  touch "$STATE/restorecon-fails"
  err="$(setup "$TOKEN" 2>&1 >/dev/null)"; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 when restorecon fails (got $rc)"
  grep -q '^WARNING: setup.sh failed at line [0-9]' <<<"$err" || fail "setup prints a WARNING naming the line ($err)"
}

test_setup_check_fails() {
  new_setup_state
  rm "$STATE/dig/127.0.0.1_5300_example.com"
  err="$(setup "$TOKEN" 2>&1 >/dev/null)"; rc=$?
  [ "$rc" = 1 ] || fail "setup exits 1 when dnsdist does not answer on 5300 (got $rc)"
  grep -q '^WARNING:' <<<"$err" || fail "setup prints WARNING when the check fails ($err)"
}

for t in test_hostname_creates_label test_hostname_chown_fails \
  test_hostname_empty_label_file test_hostname_stable test_rotate test_rotate_stats_fails \
  test_set_public_ip_replaces test_set_public_ip_bad_input test_check_healthy \
  test_check_cert_soon test_check_cert_expired test_check_cert_missing \
  test_check_dnsdist_inactive test_check_unbound_inactive test_check_no_answer \
  test_check_no_redirect_rule test_check_tls_handshake test_check_other_listener test_status \
  test_status_no_cert test_cert_installed test_dnsdist_skips_probe_queries test_usage test_setup_token \
  test_setup_no_token test_setup_firewall test_setup_restarts_fallback test_setup_lego \
  test_setup_issuance_fails_forgets_new_token test_setup_issuance_fails_keeps_old_token \
  test_setup_bad_checksum test_setup_public_ip test_setup_files test_setup_reload_fails \
  test_setup_unexpected_failure test_setup_check_fails test_setup_enables_epel \
  test_unbound_conf_no_trust_anchor test_setup_selinux_port; do
  "$t"
  echo "ok $t"
done

echo ok
