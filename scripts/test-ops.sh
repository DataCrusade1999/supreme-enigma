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

# The CMS server's commands.
for args in "" bogus; do
  # shellcheck disable=SC2086 # empty means no subcommand
  run_ops --no-input cms $args
  [ "$rc" = 2 ] || fail "cms $args exits 2 (got $rc)"
  grep -q "cms takes" <<<"$err" || fail "cms $args says 'cms takes' (got: $err)"
done
run_ops --no-input cms sign bogus
[ "$rc" = 2 ] || fail "cms sign bogus exits 2 (got $rc)"
grep -q "dev, stage or prod" <<<"$err" || fail "cms sign bogus names the instances (got: $err)"
run_ops cms sign dev
[ "$rc" = 2 ] || fail "cms sign exits 2 without a terminal (got $rc)"
grep -q "terminal" <<<"$err" || fail "cms sign says it needs a terminal (got: $err)"

for args in "token bogus site" "token dev bogus"; do
  # shellcheck disable=SC2086 # separate words
  run_ops --no-input cms $args
  [ "$rc" = 2 ] || fail "cms $args exits 2 (got $rc)"
  grep -q "cms token takes" <<<"$err" || fail "cms $args says what it takes (got: $err)"
done
run_ops cms token dev site
[ "$rc" = 2 ] || fail "cms token exits 2 without a terminal (got $rc)"
grep -q "terminal" <<<"$err" || fail "cms token says it needs a terminal (got: $err)"

# prepare_ssh: the VPN server directly or through the Bastion, the CMS server only through it.
sshfn="$(sed -n '/^prepare_ssh()/,/^}/p' "$script")"
ssh_settings() { # ssh_settings OPEN [HOST]
  (
    # shellcheck disable=SC2034 # for the function eval brings in below
    VIA=auto SSH_KEY=$work/key CACHE_DIR=$work SSH_CFG=$work/cfg VPN_TUNNEL_IP=10.66.66.1 CMS_IP=10.0.1.10
    tcp_open() { [ "$1" = 10.66.66.1 ] && [ "$open" = yes ]; }
    # shellcheck disable=SC2034 # for the same function
    bastion_session() { VM_IP=${1:-10.0.0.50} BASTION_SESSION=session BASTION_HOST=bastion; }
    bastion_quiet() { :; }
    die() { echo "die $*" >&2; exit "$1"; }
    open=$1
    eval "$sshfn"
    prepare_ssh ${2:+"$2"} 2>&1
    cat "$work/cfg"
  )
}
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
touch "$work/key" "$work/key.pub"
got="$(ssh_settings yes)"
grep -q "^Host looper-vpn$" <<<"$got" && grep -q "HostName 10.66.66.1$" <<<"$got" || fail "the VPN server directly (got: $got)"
got="$(ssh_settings no)"
grep -q "HostName 10.0.0.50$" <<<"$got" && grep -q ProxyCommand <<<"$got" || fail "the VPN server through the Bastion (got: $got)"
got="$(ssh_settings yes looper-cms)"
grep -q "^Host looper-cms$" <<<"$got" && grep -q "HostKeyAlias looper-cms$" <<<"$got" || fail "the CMS server has its own name and host key (got: $got)"
grep -q "HostName 10.0.1.10$" <<<"$got" && grep -q ProxyCommand <<<"$got" || fail "the CMS server only through the Bastion (got: $got)"

# cms_sign with a throwaway CA and a stand-in for the server: each certificate reaches its
# own instance, and the CA key is neither shown nor left behind.
export MSYS_NO_PATHCONV=1
native() { cygpath -m "$1" 2>/dev/null || printf '%s' "$1"; }
w="$(native "$work")"
mkdir -p "$work/repo/infra/vpn/scripts" "$work/repo/infra/prod/account" "$work/tmp"
cp "$(dirname "$0")/../infra/vpn/scripts/sign-vm-cert.sh" "$work/repo/infra/vpn/scripts/"
openssl ecparam -name prime256v1 -genkey -noout -out "$w/ca.key" 2>/dev/null
openssl req -new -x509 -key "$w/ca.key" -subj /CN=test-ca -days 1 -out "$w/repo/infra/prod/account/vpn-ca.pem" 2>/dev/null
for i in dev stage; do
  openssl ecparam -name prime256v1 -genkey -noout -out "$w/$i.key" 2>/dev/null
  openssl req -new -key "$w/$i.key" -subj "/CN=cms-$i" -out "$w/$i.csr" 2>/dev/null
done
signfn="$(sed -n '/^cms_sign()/,/^}/p' "$script")"
sign_with() { # sign_with CA_KEY_FILE
  # shellcheck disable=SC2034 # for the function eval brings in below
  REPO=$work/repo VPN_DIR=$work/repo/infra/vpn TMPDIR=$work/tmp
  export TMPDIR
  ok() { echo "OK $*"; }
  die() { echo "die $*"; exit "$1"; }
  cms_run() {
    echo "RUN $1" >>"$work/runs"
    case "$1" in
      *"cms-dev "*csr.pem*) cat "$work/dev.csr" ;;
      *"cms-stage "*csr.pem*) cat "$work/stage.csr" ;;
      *"cms-dev "*cert.pem*) cat >"$work/dev.cert" ;;
      *"cms-stage "*cert.pem*) cat >"$work/stage.cert" ;;
    esac
  }
  eval "$signfn"
  cms_sign dev stage <"$1" 2>&1
}
# Another key than the CA's: nothing may reach the server. `if` turns set -e off inside, as
# ops.sh's menu does.
if signed="$(sign_with "$work/dev.key")"; then fail "cms sign accepts a wrong CA key (got: $signed)"; fi
grep -q "^OK" <<<"$signed" && fail "cms sign reports success with a wrong CA key (got: $signed)"
grep -q "cert.pem\|start" "$work/runs" && fail "cms sign goes on after a wrong CA key"
signed="$(sign_with "$work/ca.key")" || fail "cms sign fails (got: $signed)"
for i in dev stage; do
  openssl verify -CAfile "$w/repo/infra/prod/account/vpn-ca.pem" "$w/$i.cert" >/dev/null 2>&1 || fail "cms-$i's certificate is from the CA (got: $signed)"
  openssl x509 -in "$w/$i.cert" -noout -subject | grep -q "cms-$i" || fail "cms-$i got another's certificate"
done
grep -q "press Enter" <<<"$signed" || fail "cms sign says to press Enter, which a key copied without its last line break needs"
grep -q "PRIVATE KEY" <<<"$signed" && fail "cms sign shows the CA key"
grep -q "PRIVATE KEY" "$work"/dev.cert "$work"/stage.cert "$work/runs" && fail "cms sign sends the CA key"
[ -z "$(ls -A "$work/tmp")" ] || fail "cms sign leaves files behind"
# Root must not open a file in an instance's home: a link there could lead anywhere.
grep "/home/" "$work/runs" | grep -v "sudo runuser -u cms-" && fail "cms sign opens an instance's files as root"

# cms_token with stand-ins for AWS and the server: the token reaches the right account and
# is neither shown, nor an argument, nor left behind.
tokenfn="$(sed -n '/^cms_token()/,/^)/p' "$script")"
good="$(printf '0123456789abcdef%.0s' $(seq 16))"
store() { # store TEXT INSTANCE KIND [fail-aws|fail-run]
  rm -f "$work/aws" "$work/stored" "$work/runs"
  # shellcheck disable=SC2034 # for the function eval brings in below
  TMPDIR=$work/tmp mode=${4:-}
  export TMPDIR
  ok() { echo "OK $*"; }
  die() { echo "die $*"; exit "$1"; }
  native_path() { native "$1"; }
  awsx() {
    echo "$*" >>"$work/aws"
    local a
    for a in "$@"; do case "$a" in file://*) cat "${a#file://}" >"$work/stored" ;; esac; done
    [ "$mode" != fail-aws ]
  }
  cms_run() { echo "$1" >>"$work/runs"; [ "$mode" != fail-run ]; }
  eval "$tokenfn"
  cms_token "$2" "$3" <<<"$1" 2>&1
}
for bad in "" "${good%?}" "${good}0" "${good%?}g" "${good^^}"; do
  if said="$(store "$bad" dev site)"; then fail "cms token takes '$bad'"; fi
  [ ! -e "$work/aws" ] && [ ! -e "$work/runs" ] || fail "cms token goes on with '$bad'"
done
said="$(store "$good "$'\r' stage draft)" || fail "cms token fails (got: $said)"
[ "$(jq -r '.Name, .Type, .Overwrite, .Value' <"$work/stored" | tr -d '\r' | xargs)" = "/cms/DRAFT_TOKEN SecureString true $good" ] || fail "cms token stores the token, trimmed"
grep -q "^stage rw ssm put-parameter " "$work/aws" || fail "cms token uses the instance's own account ($(cat "$work/aws"))"
grep -q "cms-stage .*/opt/cms/instance/cms-restart.sh" "$work/runs" || fail "cms token restarts the instance"
grep -q "$good" <<<"$said" && fail "cms token shows the token"
grep -q "$good" "$work/aws" "$work/runs" && fail "cms token puts the token in a command"
if said="$(store "$good" prod site fail-aws)"; then fail "cms token reports success when AWS refuses"; fi
[ ! -e "$work/runs" ] || fail "cms token restarts although nothing was stored"
if said="$(store "$good" prod site fail-run)"; then fail "cms token reports success without a restart"; fi
grep -q "is stored.*cms-restart.sh" <<<"$said" || fail "cms token says how to finish (got: $said)"
[ -z "$(ls -A "$work/tmp")" ] || fail "cms token leaves files behind"

help="$(bash "$script" help 2>&1)"
for w in "pihole status" "pihole off" "pihole on" "pihole install" "dns status" "dns rotate" "dns install" \
  "cms ssh" "cms status" "cms sign" "cms install" "cms token"; do
  grep -q "$w" <<<"$help" || fail "help mentions '$w'"
done

echo ok
