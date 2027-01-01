#!/usr/bin/env bash
# Owner operations: reach the Oracle VPN and CMS VMs, check their health, and manage the
# SES sandbox test recipients in the AWS dev and stage accounts.
#
# Run with no arguments on a terminal for a menu. `ops.sh help` lists the
# commands. Without a terminal (or with --no-input) it never prompts: missing
# input exits 2, and changes that need confirming need --yes.
#
# Background: docs/runbooks/vpn.md, cms.md and nonprod-email-testing.md.
set -euo pipefail

# From PowerShell, `bash` is WSL's, which sees none of the Windows CLIs.
if grep -qi microsoft /proc/version 2>/dev/null; then
  echo "ops.sh: this is WSL; run it with Git Bash:  & 'C:\\Program Files\\Git\\bin\\bash.exe' scripts/ops.sh ..." >&2
  exit 2
fi

REPO="$(cd "$(dirname "$0")/.." && pwd)"
VPN_DIR="$REPO/infra/vpn"
AWS_REGION="us-east-1"
OCI_PROFILE="${OCI_PROFILE:-personal-oci}"
OCI_REGION="us-sanjose-1"
SSH_KEY="${VPN_SSH_KEY:-$HOME/.ssh/oci_vpn}"
VPN_TUNNEL_IP="10.66.66.1"
CMS_IP="10.0.1.10" # fixed in infra/cms/instance.tf
VPN_TABLE="bgm-looper-vpn"
CACHE_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/looper-ops"
OUTPUTS_CACHE="$CACHE_DIR/vpn-outputs.json"
SSH_CFG="$CACHE_DIR/ssh_config"
SES_TAG_KEY="managed-by"
SES_TAG_VALUE="looper-ops"
STALE_SECONDS=180
CERT_WARN_DAYS=30

INTERACTIVE=0
if [ -t 0 ] && [ -t 1 ]; then INTERACTIVE=1; fi
YES=0 FORCE=0 REFRESH=0 DEEP=0 VIA=auto PORT=2222 ENV_ARG=both
FAILS=0 WARNS=0

# Colour and symbols on a terminal; plain words when piped, so output stays greppable.
if [ -t 1 ]; then
  C_OK=$'\e[32m' C_WARN=$'\e[33m' C_BAD=$'\e[31m' C_ACC=$'\e[36m' C_DIM=$'\e[2m' C_B=$'\e[1m' C_N=$'\e[0m'
  S_OK='✔' S_WARN='▲' S_BAD='✘' S_INFO='•'
else
  C_OK='' C_WARN='' C_BAD='' C_ACC='' C_DIM='' C_B='' C_N=''
  S_OK='ok  ' S_WARN='warn' S_BAD='FAIL' S_INFO='info'
fi

ok()   { printf '  %s%s%s  %s\n' "$C_OK" "$S_OK" "$C_N" "$*"; }
warn() { printf '  %s%s%s  %s\n' "$C_WARN" "$S_WARN" "$C_N" "$*"; WARNS=$((WARNS + 1)); }
bad()  { printf '  %s%s%s  %s%s%s\n' "$C_BAD" "$S_BAD" "$C_N" "$C_BAD" "$*" "$C_N"; FAILS=$((FAILS + 1)); }
info() { printf '  %s%s  %s%s\n' "$C_DIM" "$S_INFO" "$*" "$C_N"; }
die()  { local code=$1; shift; printf '%s%s ops.sh:%s %s\n' "$C_BAD" "$S_BAD" "$C_N" "$*" >&2; exit "$code"; }

section() { printf '\n%s%s── %s%s\n' "$C_ACC" "$C_B" "$*" "$C_N"; }

summary() {
  echo
  if [ "$FAILS" -gt 0 ]; then
    printf '%s%s %s failed, %s warnings%s\n' "$C_BAD$C_B" "$S_BAD" "$FAILS" "$WARNS" "$C_N"
  elif [ "$WARNS" -gt 0 ]; then
    printf '%s%s all checks passed, %s warnings%s\n' "$C_WARN$C_B" "$S_WARN" "$WARNS" "$C_N"
  else
    printf '%s%s all checks passed%s\n' "$C_OK$C_B" "$S_OK" "$C_N"
  fi
}

# Windows builds of jq, aws and oci end lines with CRLF.
jqr() { jq "$@" | tr -d '\r'; }

usage() {
  cat <<'EOF'
usage: ops.sh [command] [options]

VPN VM (Oracle Cloud)
  ssh [-- CMD...]         SSH to the VM: over the VPN when connected, else the Bastion
                          (which first sets the Bastion allowlist to your public IP)
  health [--deep]         Agent report, certificate, instance state, Bastion allowlist;
                          --deep adds on-VM checks over SSH. Exits 1 when unhealthy.
  logs [N]                Last N lines of the vpn-agent journal (default 50)
  tunnel [--port P]       Bastion port forward localhost:P -> VM:22 (default 2222)
  deploy-agent            Run infra/vpn/scripts/deploy-agent.sh against the VM
  pihole status           Pi-hole mode (pihole or fallback), image date and checks
  pihole off              Turn ad blocking off (VPN DNS through Unbound, Quad9 as backup);
                          also restores the forward rules after a firewalld reload
  pihole on               Switch VPN DNS back to Pi-hole
  pihole install          Copy infra/vpn/pihole/ to the VM and run its setup
  dns status              Private DNS (DNS over TLS on 853): hostname, certificate and checks
  dns rotate              Make a new secret hostname; the old one stops working (confirms first)
  dns install             Copy infra/vpn/dns/ to the VM and run its setup

CMS server (Oracle Cloud, always through the Bastion)
  cms ssh [-- CMD...]     SSH to the server
  cms status              Caddy, the three instances, certificates, ports, SELinux
  cms sign [INSTANCE...]  Sign and install the certificates of dev, stage or prod (default
                          all three) and start them; asks for the CA key
  cms token INSTANCE site|draft
                          Store an API token made in that instance's admin panel, and
                          restart it; asks for the token
  cms install             Copy infra/cms/server/ to the server and run its setup

SES sandbox test recipients (AWS dev and stage accounts only)
  ses add EMAIL           Verify EMAIL (sends a link; re-sends if one ops.sh added is unverified)
  ses status EMAIL        Verification and suppression status
  ses list                Every identity in the account
  ses remove EMAIL        Delete an identity that ops.sh added (--force for others)
  ses unsuppress EMAIL    Take EMAIL off the account's suppression list

Setup
  doctor                  Tools, AWS and OCI sessions, SSH key, Bastion allowlist
  login [aws|oci|all]     Sign in where the session has expired (--force: sign in anyway)

Options
  --env dev|stage|both    AWS environment for ses (default both)
  --via auto|vpn|bastion  SSH route (default auto)
  --refresh               Re-read the Terraform outputs instead of the cache
  -y, --yes               Confirm changes without prompting
  -n, --no-input          Never prompt, even on a terminal
  --force                 ses add/remove: allow identities ops.sh did not add;
                          login: sign in even when the session is valid

Environment: VPN_SSH_KEY (default ~/.ssh/oci_vpn), OCI_PROFILE (default personal-oci)
EOF
}

# ---------------------------------------------------------------- input

need_arg() { # need_arg VALUE LABEL -> prints VALUE, prompting on a terminal if empty
  if [ -n "$1" ]; then printf '%s' "$1"; return 0; fi
  [ "$INTERACTIVE" = 1 ] || die 2 "missing $2 (see: ops.sh help)"
  local v
  read -r -p "$2: " v
  [ -n "$v" ] || die 2 "missing $2"
  printf '%s' "$v"
}

confirm() {
  [ "$YES" = 1 ] && return 0
  [ "$INTERACTIVE" = 1 ] || die 2 "$1: pass --yes to confirm without a terminal"
  local a
  read -r -p "$1 [y/N] " a
  [[ "$a" =~ ^[yY] ]]
}

check_email() {
  [[ "$1" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || die 2 "not an email address: $1"
}

ses_envs() {
  case "$ENV_ARG" in
    dev) echo dev ;;
    stage) echo stage ;;
    both) echo "dev stage" ;;
    *) die 2 "--env takes dev, stage or both, the AWS dev and stage accounts (production's SES is not managed here)" ;;
  esac
}

# ---------------------------------------------------------------- AWS

# Every aws call goes through awsx, so none can fall back to the session's
# AWS_PROFILE (production) or the profile's ap-south-1 default region.
profile_for() { # profile_for ENV ro|rw -> sets PROFILE
  case "$1" in
    prod) PROFILE=personal ;;
    dev) PROFILE=personal-dev ;;
    stage) PROFILE=personal-stage ;;
    *) die 2 "unknown environment: $1" ;;
  esac
  if [ "$2" = ro ]; then PROFILE="$PROFILE-ro"; fi
}

awsx() { # awsx ENV ro|rw ARGS...
  profile_for "$1" "$2"
  shift 2
  aws --profile "$PROFILE" --region "$AWS_REGION" --output json "$@"
}

aws_valid() { awsx "$1" "$2" sts get-caller-identity >/dev/null 2>&1; }

need_aws() {
  aws_valid "$1" "$2" || die 3 "AWS session for profile $PROFILE is not valid. Run: ops.sh login aws"
}

# ---------------------------------------------------------------- OCI

ocix() {
  OCI_CLI_SUPPRESS_FILE_PERMISSIONS_WARNING=True \
    oci --profile "$OCI_PROFILE" --auth security_token --region "$OCI_REGION" "$@" </dev/null
}

# stdin is /dev/null so an expired session fails instead of prompting.
oci_valid() {
  OCI_CLI_SUPPRESS_FILE_PERMISSIONS_WARNING=True \
    oci session validate --profile "$OCI_PROFILE" --region "$OCI_REGION" </dev/null >/dev/null 2>&1
}

need_oci() { oci_valid || die 3 "OCI session for $OCI_PROFILE has expired. Run: ops.sh login oci"; }

native_path() { cygpath -w "$1" 2>/dev/null || printf '%s' "$1"; }

# ---------------------------------------------------------------- Terraform outputs

# The outputs (instance and Bastion OCIDs, private IP) change only on a
# rebuild, so they are cached outside the repo. --refresh re-reads them.
load_outputs() {
  [ -n "${OUT_JSON:-}" ] && return 0
  if [ "$REFRESH" = 0 ] && [ -s "$OUTPUTS_CACHE" ]; then
    OUT_JSON=$(cat "$OUTPUTS_CACHE")
    return 0
  fi
  command -v terraform >/dev/null || { echo "terraform is not installed" >&2; return 1; }
  if [ ! -d "$VPN_DIR/.terraform" ]; then
    echo "Initialising infra/vpn (first run only)..." >&2
    (cd "$VPN_DIR" && AWS_PROFILE=personal terraform init -input=false -no-color >&2) || return 1
  fi
  OUT_JSON=$(cd "$VPN_DIR" && AWS_PROFILE=personal terraform output -json -no-color | tr -d '\r') || {
    echo "terraform output failed; is the AWS session valid? (ops.sh login aws)" >&2
    return 1
  }
  printf '%s' "$OUT_JSON" | jq -e '.bastion_id.value' >/dev/null 2>&1 || {
    echo "terraform output has no bastion_id; has infra/vpn been applied?" >&2
    OUT_JSON=''
    return 1
  }
  mkdir -p "$CACHE_DIR"
  printf '%s\n' "$OUT_JSON" >"$OUTPUTS_CACHE"
}

out() { printf '%s' "$OUT_JSON" | jqr -er --arg k "$1" '.[$k].value'; }

# ---------------------------------------------------------------- SSH

tcp_open() { # tcp_open HOST PORT, 3 s limit
  command -v timeout >/dev/null || return 1
  timeout 3 bash -c "exec 3<>/dev/tcp/$1/$2" 2>/dev/null
}

# Reuse an ACTIVE port-forwarding session to the VM made with this key and
# with more than 15 minutes left; otherwise create one (valid 3 hours).
bastion_session() { # bastion_session [IP], by default the VPN VM's
  need_oci
  load_outputs || die 3 "cannot read the infra/vpn Terraform outputs"
  local bastion pub now id key
  bastion=$(out bastion_id)
  VM_IP=${1:-$(out private_ip)}
  ensure_allowlist "$bastion"
  pub=$(awk '{print $2}' "$SSH_KEY.pub")
  now=$(date +%s)
  BASTION_SESSION=''
  for id in $(ocix bastion session list --bastion-id "$bastion" --session-lifecycle-state ACTIVE --all 2>/dev/null |
    jqr -r --arg ip "$VM_IP" --argjson now "$now" '
      (.data // [])[]
      | select(."target-resource-details"."target-resource-private-ip-address" == $ip
               and ."target-resource-details"."target-resource-port" == 22)
      | select(((."time-created" | sub("\\.[0-9]+"; "") | sub("\\+00:00$"; "Z") | fromdateiso8601)
                + ."session-ttl-in-seconds" - $now) > 900)
      | .id' 2>/dev/null); do
    key=$(ocix bastion session get --session-id "$id" 2>/dev/null |
      jqr -r '.data."key-details"."public-key-content" // ""' | awk '{print $2}')
    if [ "$key" = "$pub" ]; then BASTION_SESSION=$id; break; fi
  done
  if [ -z "$BASTION_SESSION" ]; then
    echo "Creating a Bastion session (about a minute)..." >&2
    BASTION_SESSION=$(ocix bastion session create-port-forwarding --bastion-id "$bastion" \
      --target-private-ip "$VM_IP" --target-port 22 \
      --ssh-public-key-file "$(native_path "$SSH_KEY.pub")" --session-ttl 10800 \
      --display-name owner --wait-for-state SUCCEEDED --wait-for-state FAILED \
      --query 'data.resources[0].identifier' --raw-output 2>/dev/null | tr -d '\r') || true
    local state=''
    if [ -n "$BASTION_SESSION" ]; then
      state=$(ocix bastion session get --session-id "$BASTION_SESSION" 2>/dev/null |
        jqr -r '.data."lifecycle-state" // ""') || true
    fi
    if [ "$state" != ACTIVE ]; then
      die 1 "Bastion session failed (state: ${state:-none})"
    fi
  fi
  BASTION_HOST="host.bastion.$OCI_REGION.oci.oraclecloud.com"
  if [ -z "${state:-}" ]; then return 0; fi
  # A new session is ACTIVE before the Bastion accepts its key: the first
  # connection in its first half minute or so gets "Permission denied (publickey)".
  local i
  for i in 1 2 3 4 5 6 7 8 9; do
    if ! timeout 20 ssh -i "$SSH_KEY" -o IdentitiesOnly=yes -o BatchMode=yes \
      -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 \
      -W "$VM_IP:22" "$BASTION_SESSION@$BASTION_HOST" </dev/null 2>&1 | grep -q 'Permission denied'; then
      return 0
    fi
    echo "Waiting for the Bastion to accept the new session's key ($i)..." >&2
    sleep 10
  done
  die 1 "the Bastion still refuses the new session's key"
}

# Oracle's Bastion offers no post-quantum key exchange and we can't change it,
# so OpenSSH 10.1+ warns on that hop every time. The VM itself uses ML-KEM
# (40-pq-kex.conf in infra/vpn/cloud-init.yaml.tftpl), so its hop still warns
# if that ever regresses. Older clients don't know the option; leave it out.
bastion_quiet() {
  if ssh -G -o WarnWeakCrypto=no localhost >/dev/null 2>&1; then printf '%s' '-o WarnWeakCrypto=no'; fi
}

# Writes an ssh config with one host: looper-vpn, for either route, or looper-cms, which
# only the Bastion reaches. The VM's host key is stored under that alias whichever route
# is used, so after a rebuild: ssh-keygen -R looper-vpn (or looper-cms).
prepare_ssh() { # prepare_ssh [looper-vpn|looper-cms]
  local host=${1:-looper-vpn} ip=''
  [ -f "$SSH_KEY" ] && [ -f "$SSH_KEY.pub" ] || die 1 "SSH key $SSH_KEY(.pub) not found; set VPN_SSH_KEY"
  local route=$VIA
  if [ "$host" = looper-cms ]; then route=bastion ip=$CMS_IP; fi
  case "$route" in
    auto) if tcp_open "$VPN_TUNNEL_IP" 22; then route=vpn; else route=bastion; fi ;;
    vpn | bastion) ;;
    *) die 2 "--via takes auto, vpn or bastion" ;;
  esac
  mkdir -p "$CACHE_DIR"
  {
    echo "Host $host"
    echo "  User opc"
    echo "  IdentityFile \"$SSH_KEY\""
    echo "  IdentitiesOnly yes"
    echo "  ServerAliveInterval 30"
    echo "  HostKeyAlias $host"
    echo "  StrictHostKeyChecking accept-new"
    if [ "$route" = vpn ]; then
      echo "  HostName $VPN_TUNNEL_IP"
      echo "  ConnectTimeout 5"
    else
      bastion_session ${ip:+"$ip"}
      echo "  HostName $VM_IP"
      echo "  ConnectTimeout 20"
      echo "  ProxyCommand ssh -i \"$SSH_KEY\" $(bastion_quiet) -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -W %h:%p -p 22 $BASTION_SESSION@$BASTION_HOST"
    fi
  } >"$SSH_CFG"
  echo "(route: $route)" >&2
}

guard_remote() {
  case "$*" in
    *wg*private-key* | *wg*dump*) die 2 "refusing: that prints the WireGuard server's private key" ;;
  esac
}

cmd_ssh() {
  guard_remote "$@"
  prepare_ssh
  ssh -F "$SSH_CFG" looper-vpn "$@"
}

cmd_logs() {
  local n=${1:-50}
  [[ "$n" =~ ^[0-9]+$ ]] || die 2 "logs takes a line count"
  prepare_ssh
  ssh -F "$SSH_CFG" looper-vpn "sudo journalctl -u vpn-agent -n $n --no-pager"
}

cmd_tunnel() {
  [[ "$PORT" =~ ^[0-9]+$ ]] || die 2 "--port takes a number"
  [ -f "$SSH_KEY" ] || die 1 "SSH key $SSH_KEY not found; set VPN_SSH_KEY"
  bastion_session
  echo "Forwarding localhost:$PORT to the VM's port 22. Ctrl-C closes it. In another shell:"
  echo "  ssh -i \"$SSH_KEY\" -p $PORT opc@localhost"
  # shellcheck disable=SC2046 # bastion_quiet prints zero or two words
  ssh -i "$SSH_KEY" $(bastion_quiet) -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new \
    -o ServerAliveInterval=30 -N -L "$PORT:$VM_IP:22" "$BASTION_SESSION@$BASTION_HOST"
}

cmd_deploy_agent() {
  prepare_ssh
  # deploy-agent.sh splits SSH_OPTS on whitespace, so the config path it gets
  # must have none: copy the config to a temporary file when it does.
  DEPLOY_CFG=$SSH_CFG
  case "$DEPLOY_CFG" in
    *[[:space:]]*)
      DEPLOY_CFG=$(mktemp)
      trap 'rm -f "$DEPLOY_CFG"' EXIT
      cp "$SSH_CFG" "$DEPLOY_CFG"
      ;;
  esac
  case "$DEPLOY_CFG" in
    *[[:space:]]*) die 1 "the temporary directory path has a space; set TMPDIR to one without" ;;
  esac
  SSH_OPTS="-F $DEPLOY_CFG" bash "$VPN_DIR/scripts/deploy-agent.sh" looper-vpn
}

# ---------------------------------------------------------------- health

my_ip() { curl -fsS --max-time 5 https://checkip.amazonaws.com 2>/dev/null | tr -d '\r\n '; }

bastion_allowlist() {
  ocix bastion bastion get --bastion-id "$1" 2>/dev/null | jqr -r '.data."client-cidr-block-allow-list"[]?'
}

check_allowlist() { # needs a valid OCI session and the outputs
  local myip allow
  myip=$(my_ip) || myip=''
  if [ -z "$myip" ]; then warn "could not look up your public IP"; return 0; fi
  allow=$(bastion_allowlist "$(out bastion_id)") || allow=''
  if printf '%s\n' "$allow" | grep -qxF "$myip/32"; then
    ok "your public IP is on the Bastion allowlist"
  else
    info "your public IP is not on the Bastion allowlist yet; the next Bastion connection sets it"
  fi
}

# Terraform ignores the allowlist after creation (infra/vpn/bastion.tf), so it
# is kept here: replaced with this machine's public IP /32 when that is not on
# it. Sessions and tunnels already open keep working.
ensure_allowlist() {
  local bastion=$1 myip allow
  myip=$(my_ip) || myip=''
  [ -n "$myip" ] || die 1 "could not look up your public IP (https://checkip.amazonaws.com)"
  allow=$(bastion_allowlist "$bastion") || allow=''
  if printf '%s\n' "$allow" | grep -qxF "$myip/32"; then return 0; fi
  echo "Setting the Bastion allowlist to $myip/32 (about a minute)..." >&2
  MSYS_NO_PATHCONV=1 ocix bastion bastion update --bastion-id "$bastion" \
    --client-cidr-list "[\"$myip/32\"]" --force \
    --wait-for-state SUCCEEDED --wait-for-state FAILED >/dev/null 2>&1 || true
  allow=$(bastion_allowlist "$bastion") || allow=''
  printf '%s\n' "$allow" | grep -qxF "$myip/32" || die 1 "could not update the Bastion allowlist to $myip/32"
}

fmt_date() { date -u -d "@$1" '+%Y-%m-%d' 2>/dev/null || date -u -r "$1" '+%Y-%m-%d'; }

health_report() {
  if ! aws_valid prod ro; then bad "AWS session (personal-ro) not valid: ops.sh login aws"; return 0; fi
  local srv des now last cert applied endpoint npeers recent err desired
  srv=$(awsx prod ro dynamodb get-item --table-name "$VPN_TABLE" --key '{"pk":{"S":"server"}}')
  des=$(awsx prod ro dynamodb get-item --table-name "$VPN_TABLE" --key '{"pk":{"S":"desired"}}')
  if [ -z "$(printf '%s' "$srv" | jqr -r '.Item.pk.S // empty')" ]; then
    bad "the agent has never reported (no server item in $VPN_TABLE)"
    return 0
  fi
  now=$(date +%s)
  # error goes last: an empty tab-separated field would shift the others.
  IFS=$'\t' read -r last cert applied endpoint npeers recent err < <(printf '%s' "$srv" |
    jqr -r --argjson now "$now" --argjson win "$STALE_SECONDS" '.Item | [
      (.lastSeen.N // "0"), (.certNotAfter.N // "0"), (.appliedVersion.N // "0"),
      (.endpoint.S // "?"), ((.peers.M // {}) | length),
      ([(.peers.M // {})[] | (.M.latestHandshake.N // "0") | tonumber | select(. > $now - $win)] | length),
      (.error.S // "-") ] | @tsv')
  desired=$(printf '%s' "$des" | jqr -r '.Item.version.N // "0"')

  local age=$((now - last))
  if [ "$age" -le "$STALE_SECONDS" ]; then
    ok "agent reported ${age}s ago (endpoint $endpoint)"
  else
    bad "agent last reported $((age / 60)) min ago; it reports every 60s (ops.sh logs, or ops.sh health --deep)"
  fi
  if [ "$err" = "-" ]; then ok "agent reports no error"; else bad "agent error: $err"; fi
  if [ "$applied" -ge "$desired" ]; then
    ok "peer config applied (version $applied)"
  else
    bad "agent applied version $applied, dashboard wants $desired"
  fi
  local days=$(((cert - now) / 86400))
  if [ "$cert" -le "$now" ]; then
    bad "agent certificate expired $(fmt_date "$cert"): rotate it (docs/runbooks/vpn.md)"
  elif [ "$days" -lt "$CERT_WARN_DAYS" ]; then
    warn "agent certificate expires in $days days ($(fmt_date "$cert")): rotate it (docs/runbooks/vpn.md)"
  else
    ok "agent certificate valid $days more days (until $(fmt_date "$cert"))"
  fi
  ok "$npeers peers, $recent with a handshake in the last $((STALE_SECONDS / 60)) min"
}

health_oci() {
  if ! oci_valid; then info "skipping instance and Bastion checks: OCI session expired (ops.sh login oci)"; return 0; fi
  if ! load_outputs; then bad "cannot read the infra/vpn Terraform outputs"; return 0; fi
  local state bstate
  state=$(ocix compute instance get --instance-id "$(out instance_id)" 2>/dev/null |
    jqr -r '.data."lifecycle-state" // "unknown"') || state=unknown
  if [ "$state" = RUNNING ]; then ok "instance RUNNING"; else bad "instance state: $state"; fi
  bstate=$(ocix bastion bastion get --bastion-id "$(out bastion_id)" 2>/dev/null |
    jqr -r '.data."lifecycle-state" // "unknown"') || bstate=unknown
  if [ "$bstate" = ACTIVE ]; then ok "Bastion ACTIVE"; else bad "Bastion state: $bstate"; fi
  check_allowlist
  check_public_dns "$(out public_ip)"
}

# The VM's public address must not answer DNS or serve the Pi-hole admin page.
check_public_dns() { # check_public_dns IP
  local ip=$1 p o=''
  for p in 53 80; do
    if tcp_open "$ip" "$p"; then bad "public TCP $p is open"; else ok "public TCP $p closed"; fi
  done
  # An answer is a DNS response. dig +short prints ";; connection timed out" on stdout when nothing answers.
  if command -v dig >/dev/null; then
    if o=$(dig +short +time=2 +tries=1 "@$ip" example.com 2>/dev/null | tr -d '\r'); then
      printf '%s\n' "$o" | grep -v '^;;' | grep -q . && o=answer || o=''
    else
      o=''
    fi
  elif command -v nslookup >/dev/null; then
    o=$(nslookup -timeout=2 -retry=1 example.com "$ip" 2>/dev/null | tr -d '\r' |
      awk '/^Name:/ { n = 1; next } n && NF { f = 1 } END { if (f) print "answer" }') || o=''
  else
    info "skipped the off-VM UDP 53 probe (no dig or nslookup); the on-VM checks cover it"
    return 0
  fi
  if [ "$o" = answer ]; then bad "public UDP 53 answers: open resolver"; else ok "public UDP 53 does not answer"; fi
  # Off the VM, a closed 853 cannot tell "not installed" from "broken": warn. After
  # an install, the deep check's dns-ctl check fails when nothing listens on 853.
  if tcp_open "$ip" 853; then
    ok "public TCP 853 open (Private DNS)"
    # A TLS name that is not the secret hostname must get no DNS answer: dnsdist drops it.
    if command -v dig >/dev/null && dig -h 2>&1 | grep -q '+\[no\]tls'; then
      o=$(dig +tls +tls-hostname=nosuchlabel.dns.ashutosh-pandey.com +short +time=3 +tries=1 -p 853 "@$ip" example.com 2>/dev/null | tr -d '\r' | grep -v '^;;' || true)
      if [ -n "$o" ]; then bad "TCP 853 answers for a wrong TLS name"; else ok "TCP 853 gives no answer for a wrong TLS name"; fi
    else
      info "skipped the wrong-TLS-name probe on 853 (this dig has no +tls); the on-VM checks cover it"
    fi
  else
    warn "public TCP 853 is closed (Private DNS not installed? ops.sh dns install)"
  fi
}

# Runs on the VM. Prints "OK|WARN|FAIL message" lines. Never prints keys:
# `wg show wg0 latest-handshakes` lists public keys only, and they are counted, not shown.
remote_checks() {
  # The script arrives on stdin (bash -s). bash parses the whole { } group
  # before running it, and the group's stdin is /dev/null, so no command in it
  # (ausearch reads stdin when it is not a terminal) can eat the script.
  cat <<'REMOTE'
set -u
say() { printf '%s %s\n' "$1" "$2"; }
{
s=$(sudo cloud-init status 2>/dev/null | sed -n 's/^status: //p')
if [ "$s" = done ]; then say OK "cloud-init: done"; else say FAIL "cloud-init: ${s:-unknown}"; fi
for u in wg-quick@wg0 vpn-agent firewalld dnsdist unbound; do
  st=$(systemctl is-active "$u" 2>/dev/null)
  if [ "$st" = active ]; then say OK "$u: active"; else say FAIL "$u: ${st:-unknown}"; fi
done
if sudo ss -Hulna 'sport = :51820' 2>/dev/null | grep -q .; then say OK "UDP 51820 listening"; else say FAIL "nothing listening on UDP 51820"; fi
extra=$(sudo ss -Htuln 2>/dev/null | awk '{print $1 "/" $5}' | grep -vE '/(127\.0\.0\.1|\[::1\]):' | grep -vE '^(tcp/.*:22|udp/.*:51820)$' | grep -vE '^(udp|tcp)/10\.66\.66\.1:53$|^tcp/10\.66\.66\.1:80$' | grep -vE '^tcp/0\.0\.0\.0:853$|^(udp|tcp)/0\.0\.0\.0:5300$' | sed -E 's#^(tcp|udp)/.*:([0-9]+)$#\2/\1#' | sort -u | paste -sd' ' -)
if [ -z "$extra" ]; then say OK "listening on non-loopback addresses: only 22/tcp, 51820/udp, 853/tcp, 5300 (dnsdist) and 53, 80 on 10.66.66.1"; else say WARN "unexpected listening ports: $extra"; fi
if [ "$(sysctl -n net.ipv4.ip_forward 2>/dev/null)" = 1 ]; then say OK "IPv4 forwarding on"; else say FAIL "net.ipv4.ip_forward is off"; fi
z=$(sudo firewall-cmd --get-zone-of-interface=wg0 2>/dev/null)
if [ "$z" = wg ]; then say OK "wg0 is in firewall zone wg"; else say FAIL "wg0 firewall zone: ${z:-none}"; fi
if sudo firewall-cmd --zone=wg --query-forward >/dev/null 2>&1; then say FAIL "zone wg allows intra-zone forwarding"; else say OK "zone wg: no intra-zone forwarding"; fi
if sudo sshd -T 2>/dev/null | grep -q '^kexalgorithms mlkem768x25519-sha256'; then say OK "sshd prefers post-quantum key exchange (ML-KEM)"; else say WARN "sshd does not prefer ML-KEM key exchange (40-pq-kex.conf missing?)"; fi
svc=$(sudo firewall-cmd --zone=public --list-services 2>/dev/null)
case " $svc " in
  *" ssh "* | *" cockpit "* | *" dns "* | *" http "*) say FAIL "public zone exposes: $svc" ;;
  *) say OK "public zone services: ${svc:-none}" ;;
esac
rr=$(sudo firewall-cmd --policy=wg-out --list-rich-rules 2>/dev/null)
for c in 169.254.0.0/16 10.0.0.0/16; do
  if printf '%s\n' "$rr" | grep -F "$c" | grep -q reject; then say OK "wg-out rejects $c"; else say FAIL "wg-out has no reject rule for $c"; fi
done
if printf '%s\n' "$rr" | grep -F 10.0.1.10/32 | grep -q accept; then say OK "VPN devices reach the CMS server on 443"; else say FAIL "wg-out has no rule for the CMS server (ops.sh pihole install)"; fi
a=$(dig +short +time=2 +tries=1 @10.66.66.1 cms.ashutosh-pandey.com 2>/dev/null)
if [ "$a" = 10.0.1.10 ]; then say OK "VPN devices get the CMS server's private address"; else say WARN "cms.ashutosh-pandey.com is '$a' on the VPN, so the admin panel answers 404 there (is Pi-hole off?)"; fi
n=$(sudo ausearch -m avc -ts boot 2>/dev/null | grep -c '^type=AVC' || true)
if [ "${n:-0}" = 0 ]; then say OK "no SELinux denials since boot"; else say WARN "$n SELinux denials since boot (sudo ausearch -m avc -ts boot)"; fi
c=/var/lib/vpn-agent/cert.pem
if sudo test -e "$c"; then
  end=$(sudo openssl x509 -in "$c" -noout -enddate | cut -d= -f2)
  if sudo openssl x509 -in "$c" -noout -checkend 2592000 >/dev/null; then say OK "certificate on disk valid until $end"; else say WARN "certificate on disk expires within 30 days: $end"; fi
else
  say FAIL "no agent certificate at $c"
fi
hs=$(sudo wg show wg0 latest-handshakes 2>/dev/null)
now=$(date +%s)
total=$(printf '%s\n' "$hs" | grep -c . || true)
active=$(printf '%s\n' "$hs" | awk -v n="$now" '$2 > 0 && n - $2 < 180' | wc -l)
say OK "wg0 peers: $total, active in the last 3 min: $active"
e=$(sudo journalctl -u vpn-agent --since "1 hour ago" -p err -q --no-pager 2>/dev/null | wc -l)
if [ "$e" -eq 0 ]; then say OK "no agent errors in the last hour"; else say WARN "$e agent error lines in the last hour (ops.sh logs)"; fi
d=$(df -P / | awk 'NR == 2 { sub("%", "", $5); print $5 }')
if [ "$d" -lt 85 ]; then say OK "root disk ${d}% used"; else say WARN "root disk ${d}% used"; fi
m=$(free -m | awk '/^Mem:/ { printf "%d", $7 * 100 / $2 }')
if [ "$m" -ge 10 ]; then say OK "memory available: ${m}%"; else say WARN "memory available: ${m}%"; fi
if command -v needs-restarting >/dev/null 2>&1; then
  if sudo needs-restarting -r >/dev/null 2>&1; then say OK "no reboot pending"; else say WARN "a reboot is pending for installed updates"; fi
fi
say OK "$(uptime -p)"
if [ -x /usr/local/sbin/pihole-ctl ]; then sudo /usr/local/sbin/pihole-ctl check || true; else say WARN "Pi-hole not installed (ops.sh pihole install)"; fi
if [ -x /usr/local/sbin/dns-ctl ]; then sudo /usr/local/sbin/dns-ctl check || true; else say WARN "Private DNS not installed (ops.sh dns install)"; fi
} </dev/null
REMOTE
}

# Reads "OK|WARN|FAIL message" lines on stdin; any other non-empty line is info.
render_checks() {
  local line lvl msg
  while IFS= read -r line; do
    lvl=${line%% *}
    msg=${line#* }
    case "$lvl" in
      OK) ok "$msg" ;;
      WARN) warn "$msg" ;;
      FAIL) bad "$msg" ;;
      *) [ -n "$line" ] && info "$line" ;;
    esac
  done
}

health_vm() {
  local outp
  if ! outp=$( (prepare_ssh && remote_checks | ssh -F "$SSH_CFG" -o BatchMode=yes looper-vpn 'bash -s') 2>&1 | tr -d '\r'); then
    bad "could not run the on-VM checks over SSH:"
    printf '%s\n' "$outp" | sed 's/^/      /'
    return 0
  fi
  render_checks <<<"$outp"
}

# Pi-hole on the VM: status, on, off, install. on and off change the VM's DNS,
# so they confirm first; every argument and confirm check precedes prepare_ssh.
cmd_pihole() {
  local sub=${1:-} outp stage rc f
  case "$sub" in
    status)
      prepare_ssh
      if ! outp=$(ssh -F "$SSH_CFG" -o BatchMode=yes looper-vpn 'sudo /usr/local/sbin/pihole-ctl status' 2>&1 | tr -d '\r'); then
        bad "could not read Pi-hole status over SSH:"
        printf '%s\n' "$outp" | sed 's/^/      /'
        return 1
      fi
      FAILS=0 WARNS=0
      render_checks <<<"$outp"
      [ "$FAILS" -eq 0 ]
      ;;
    off | on)
      if [ "$sub" = off ]; then
        confirm "Turn Pi-hole off (no ad blocking; VPN DNS goes through Unbound, Quad9 as backup)?" || { info "cancelled"; return 0; }
      else
        confirm "Turn Pi-hole on and stop the unfiltered DNS fallback?" || { info "cancelled"; return 0; }
      fi
      prepare_ssh
      rc=0
      ssh -F "$SSH_CFG" -o BatchMode=yes looper-vpn "sudo /usr/local/sbin/pihole-ctl $sub" || rc=$?
      return "$rc"
      ;;
    install)
      for f in pihole-ctl.sh setup.sh pihole.container dns-fallback.service; do
        [ -f "$VPN_DIR/pihole/$f" ] || die 1 "missing $VPN_DIR/pihole/$f"
      done
      prepare_ssh
      stage=$(ssh -F "$SSH_CFG" -o BatchMode=yes looper-vpn "d=\$HOME/pihole-stage.$$; mkdir -m 700 \"\$d\" && echo \"\$d\"" | tr -d '\r') ||
        die 1 "could not create a staging directory on the VM"
      rc=0
      scp -F "$SSH_CFG" -o BatchMode=yes "$VPN_DIR/pihole/pihole-ctl.sh" "$VPN_DIR/pihole/setup.sh" \
        "$VPN_DIR/pihole/pihole.container" "$VPN_DIR/pihole/dns-fallback.service" "looper-vpn:$stage/" || rc=$?
      if [ "$rc" -ne 0 ]; then
        ssh -F "$SSH_CFG" -o BatchMode=yes looper-vpn "rm -rf \"$stage\"" || true
        die 1 "could not copy the Pi-hole files to the VM"
      fi
      ssh -F "$SSH_CFG" -o BatchMode=yes looper-vpn "sudo bash $stage/setup.sh $stage; rc=\$?; rm -rf $stage; exit \$rc" || rc=$?
      return "$rc"
      ;;
    *) die 2 "pihole takes status, on, off or install" ;;
  esac
}

# Private DNS (DNS over TLS on 853) on the VM: status, rotate, install.
cmd_dns() {
  local sub=${1:-} outp stage rc f
  local files=()
  case "$sub" in
    status)
      prepare_ssh
      if ! outp=$(ssh -F "$SSH_CFG" -o BatchMode=yes looper-vpn 'sudo /usr/local/sbin/dns-ctl status' 2>&1 | tr -d '\r'); then
        bad "could not read Private DNS status over SSH:"
        printf '%s\n' "$outp" | sed 's/^/      /'
        return 1
      fi
      FAILS=0 WARNS=0
      render_checks <<<"$outp"
      [ "$FAILS" -eq 0 ]
      ;;
    rotate)
      confirm "Make a new Private DNS hostname? Every device using the old one stops resolving until it is updated." || { info "cancelled"; return 0; }
      prepare_ssh
      rc=0
      ssh -F "$SSH_CFG" -o BatchMode=yes looper-vpn 'sudo /usr/local/sbin/dns-ctl rotate' || rc=$?
      return "$rc"
      ;;
    install)
      for f in "$VPN_DIR"/dns/*; do
        [ "${f##*/}" = test.sh ] || files+=("$f")
      done
      [ -f "$VPN_DIR/dns/setup.sh" ] || die 1 "missing $VPN_DIR/dns/setup.sh"
      load_outputs || die 1 "cannot read the infra/vpn Terraform outputs"
      prepare_ssh
      stage=$(ssh -F "$SSH_CFG" -o BatchMode=yes looper-vpn "d=\$HOME/dns-stage.$$; mkdir -m 700 \"\$d\" && echo \"\$d\"" | tr -d '\r') ||
        die 1 "could not create a staging directory on the VM"
      rc=0
      scp -F "$SSH_CFG" -o BatchMode=yes "${files[@]}" "looper-vpn:$stage/" || rc=$?
      if [ "$rc" -ne 0 ]; then
        ssh -F "$SSH_CFG" -o BatchMode=yes looper-vpn "rm -rf \"$stage\"" || true
        die 1 "could not copy the Private DNS files to the VM"
      fi
      ssh -F "$SSH_CFG" -o BatchMode=yes looper-vpn "sudo bash $stage/setup.sh $stage $(out public_ip); rc=\$?; rm -rf $stage; exit \$rc" || rc=$?
      if [ "$rc" -eq 0 ] && ! ssh -F "$SSH_CFG" -o BatchMode=yes looper-vpn 'test -x /usr/local/sbin/pihole-ctl' >/dev/null 2>&1; then
        info "next: run 'ops.sh pihole install' (Pi-hole needs dnsdist, which is now up)"
      fi
      if [ "$rc" -eq 0 ] && ! ssh -F "$SSH_CFG" -o BatchMode=yes looper-vpn 'sudo test -f /opt/vpn-agent/vpn_agent/dns_stats.py' >/dev/null 2>&1; then
        info "next: run 'ops.sh deploy-agent' (the agent has no dns_stats.py, so the dashboard gets no DNS stats)"
      fi
      return "$rc"
      ;;
    *) die 2 "dns takes status, rotate or install" ;;
  esac
}

cmd_health() {
  FAILS=0 WARNS=0
  section "Agent report"
  health_report
  section "Oracle Cloud"
  health_oci
  if [ "$DEEP" = 1 ]; then
    section "On the VM"
    health_vm
  fi
  summary
  [ "$FAILS" -eq 0 ]
}

# ---------------------------------------------------------------- CMS server

cms_connect() {
  SSH_CFG="$CACHE_DIR/ssh_config_cms" # its own, so both servers can be used at once
  prepare_ssh looper-cms
}

cms_run() { ssh -F "$SSH_CFG" -o BatchMode=yes looper-cms "$1"; }

# Runs on the CMS server, like remote_checks. Never prints a token or a secret.
cms_remote_checks() {
  cat <<'REMOTE'
set -u
say() { printf '%s %s\n' "$1" "$2"; }
as() { local u=$1; shift; (cd / && sudo runuser -u "$u" -- env "HOME=/home/$u" "XDG_RUNTIME_DIR=/run/user/$(id -u "$u")" "$@"); }
{
s=$(sudo cloud-init status 2>/dev/null | sed -n 's/^status: //p')
if [ "$s" = done ]; then say OK "cloud-init: done"; else say FAIL "cloud-init: ${s:-unknown} (sudo less /var/log/cloud-init-output.log)"; fi
for u in caddy firewalld dnf-automatic.timer needs-restart.timer; do
  st=$(systemctl is-active "$u" 2>/dev/null)
  if [ "$st" = active ]; then say OK "$u: active"; else say FAIL "$u: ${st:-unknown}"; fi
done
for i in dev stage prod; do
  u=cms-$i
  if ! id "$u" >/dev/null 2>&1; then say FAIL "$i: not set up"; continue; fi
  timers="cms-credentials.timer cms-update.timer"
  if [ "$i" = prod ]; then timers="$timers cms-backup.timer"; fi
  for t in $timers; do
    [ "$(as "$u" systemctl --user is-active "$t" 2>/dev/null)" = active ] || say FAIL "$i: $t is not active"
  done
  if ! as "$u" test -s "/home/$u/aws/cert.pem"; then say WARN "$i: waiting for its certificate (ops.sh cms sign $i)"; continue; fi
  end=$(as "$u" openssl x509 -in "/home/$u/aws/cert.pem" -noout -enddate | cut -d= -f2)
  if as "$u" openssl x509 -in "/home/$u/aws/cert.pem" -noout -checkend 2592000 >/dev/null; then say OK "$i: certificate valid until $end"; else say WARN "$i: certificate expires within 30 days: $end"; fi
  port=$(sed -n 's/^PORT=//p' "/etc/cms/$u.env")
  digest=$(as "$u" cat "/home/$u/state/current" 2>/dev/null)
  refused=$(as "$u" cat "/home/$u/state/refused" 2>/dev/null)
  if [ "$(curl -s -o /dev/null -m 5 -w '%{http_code}' "http://127.0.0.1:$port/_health")" = 204 ]; then
    say OK "$i: healthy on ${digest:-an image still on trial}"
  else
    say FAIL "$i: not healthy (ops.sh cms ssh -- sudo journalctl _UID=$(id -u "$u") -n 50)"
  fi
  n=$(as "$u" podman images --quiet | sort -u | wc -l)
  if [ "$n" = 1 ] || [ "$n" = 2 ]; then say OK "$i: $n of 2 images"; else say WARN "$i: $n images, where 1 or 2 are right"; fi
  if [ -n "$refused" ]; then say WARN "$i: refused $refused, which did not get healthy"; fi
done
extra=$(sudo ss -Htuln 2>/dev/null | awk '{print $1 "/" $5}' | grep -vE '/(127\.[0-9.]+|\[::1\])(%[a-z0-9]+)?:' | grep -vE '^tcp/.*:(22|443)$' | sed -E 's#^(tcp|udp)/.*:([0-9]+)$#\2/\1#' | sort -u | paste -sd' ' -)
if [ -z "$extra" ]; then say OK "listening on non-loopback addresses: only 22/tcp and 443/tcp"; else say WARN "unexpected listening ports: $extra"; fi
svc=$(sudo firewall-cmd --zone=public --list-services 2>/dev/null)
case " $svc " in
  *" ssh "* | *" cockpit "*) say FAIL "public zone exposes: $svc" ;;
  *) say OK "public zone services: ${svc:-none}" ;;
esac
if sudo sshd -T 2>/dev/null | grep -q '^kexalgorithms mlkem768x25519-sha256'; then say OK "sshd prefers post-quantum key exchange (ML-KEM)"; else say WARN "sshd does not prefer ML-KEM key exchange (40-pq-kex.conf missing?)"; fi
if [ "$(getenforce)" = Enforcing ]; then say OK "SELinux is enforcing"; else say FAIL "SELinux: $(getenforce)"; fi
n=$(sudo ausearch -m avc -ts boot 2>/dev/null | grep -c '^type=AVC' || true)
if [ "${n:-0}" = 0 ]; then say OK "no SELinux denials since boot"; else say WARN "$n SELinux denials since boot (sudo ausearch -m avc -ts boot)"; fi
d=$(df -P / | awk 'NR == 2 { sub("%", "", $5); print $5 }')
if [ "$d" -lt 85 ]; then say OK "root disk ${d}% used"; else say WARN "root disk ${d}% used"; fi
m=$(free -m | awk '/^Mem:/ { printf "%d", $7 * 100 / $2 }')
if [ "$m" -ge 10 ]; then say OK "memory available: ${m}%"; else say WARN "memory available: ${m}%"; fi
if sudo needs-restarting -r >/dev/null 2>&1; then say OK "no reboot pending"; else say WARN "a reboot is pending for installed updates"; fi
say OK "$(uptime -p)"
} </dev/null
REMOTE
}

cms_status() {
  local outp
  cms_connect
  if ! outp=$(cms_remote_checks | cms_run 'bash -s' 2>&1 | tr -d '\r'); then
    bad "could not run the checks over SSH:"
    printf '%s\n' "$outp" | sed 's/^/      /'
    return 1
  fi
  FAILS=0 WARNS=0
  render_checks <<<"$outp"
  summary
  [ "$FAILS" -eq 0 ]
}

# Signs each instance's certificate with the offline CA, whose key comes in on stdin and
# exists only in a temporary directory while this runs. Everything in an instance's home is
# done as its user: root would follow a link planted there. Each step checks its own
# result, because set -e does nothing when the menu runs this.
cms_sign() ( # cms_sign INSTANCE...
  d=$(mktemp -d) || exit 1
  trap 'stty echo 2>/dev/null || true; rm -rf "$d"' EXIT
  umask 077
  for i in "$@"; do
    cms_run "sudo runuser -u cms-$i -- cat /home/cms-$i/aws/csr.pem" </dev/null >"$d/$i.csr" ||
      die 1 "could not read cms-$i's certificate request"
  done
  echo "Paste the CA key from the password manager, then press Enter (nothing is shown):"
  stty -echo 2>/dev/null || true
  while IFS= read -r line; do
    printf '%s\n' "$line"
    case "$line" in -----END*"PRIVATE KEY-----"*) break ;; esac
  done >"$d/ca.key"
  stty echo 2>/dev/null || true
  for i in "$@"; do
    bash "$VPN_DIR/scripts/sign-vm-cert.sh" "$d/ca.key" "$REPO/infra/prod/account/vpn-ca.pem" "$d/$i.csr" "$d/$i.pem" "cms-$i" >/dev/null ||
      die 1 "could not sign for cms-$i: is that the CA key? Nothing was installed"
  done
  rm -f "$d/ca.key"
  for i in "$@"; do
    cms_run "sudo runuser -u cms-$i -- bash -c 'cd /home/cms-$i/aws && cat >cert.pem.new && mv cert.pem.new cert.pem'" <"$d/$i.pem" ||
      die 1 "could not install cms-$i's certificate"
    cms_run "cd / && sudo runuser -u cms-$i -- env XDG_RUNTIME_DIR=/run/user/\$(id -u cms-$i) systemctl --user start --no-block cms-update.service" </dev/null ||
      die 1 "cms-$i has its certificate, but did not start; its timer tries again within 5 minutes"
    ok "cms-$i has its certificate (365 days) and is starting; see: ops.sh cms status"
  done
)

# The token goes to AWS in a file, because a command's arguments are visible to other programs.
cms_token() ( # cms_token INSTANCE site|draft
  d=$(mktemp -d) || exit 1
  trap 'stty echo 2>/dev/null || true; rm -rf "$d"' EXIT
  umask 077
  name=/cms/${2^^}_TOKEN
  echo "Paste the '$2' token of $1's admin panel, then press Enter (nothing is shown):"
  stty -echo 2>/dev/null || true
  IFS= read -r token || true
  stty echo 2>/dev/null || true
  token=${token//[[:space:]]/}
  # Not a {256}: Git Bash's regular expressions count to 255.
  [ "${#token}" = 256 ] && [ -z "${token//[0123456789abcdef]/}" ] || die 1 "that is no Strapi API token (256 characters, 0-9 and a-f). Nothing was stored"
  printf '{"Name":"%s","Type":"SecureString","Overwrite":true,"Value":"%s"}' "$name" "$token" >"$d/parameter.json"
  awsx "$1" rw ssm put-parameter --cli-input-json "file://$(native_path "$d/parameter.json")" >/dev/null ||
    die 1 "AWS did not store $name"
  restart="cd / && sudo runuser -u cms-$1 -- env XDG_RUNTIME_DIR=/run/user/\$(id -u cms-$1) systemctl --user restart cms.service"
  cms_run "$restart" </dev/null ||
    die 1 "$name is stored, but cms-$1 did not restart, so it isn't in use yet. In 'ops.sh cms ssh': $restart"
  ok "$1 has its '$2' token"
)

# The server's files again, for a change after first boot. /etc/cms, which has the
# settings, comes from first boot only (docs/runbooks/cms.md).
cms_install() {
  cms_connect
  tar -C "$REPO/infra/cms/server" --exclude=./test --exclude='check-*' -cf - . -C "$VPN_DIR/agent" requirements.txt |
    cms_run "sudo bash -euc 'umask 022; d=/opt/cms/setup; rm -rf \$d.new; mkdir \$d.new; tar -xf - -C \$d.new --no-same-owner; rm -rf \$d; mv \$d.new \$d; bash \$d/setup.sh \$d'" || die 1 "the setup failed"
  ok "installed; changed containers restart within 5 minutes"
}

cmd_cms() {
  local sub=${1:-} i
  [ $# -eq 0 ] || shift
  case "$sub" in
    ssh) cms_connect; ssh -F "$SSH_CFG" looper-cms "$@" ;;
    status) cms_status ;;
    install) cms_install ;;
    sign)
      for i in "$@"; do
        case "$i" in dev | stage | prod) ;; *) die 2 "cms sign takes dev, stage or prod, not $i" ;; esac
      done
      [ "$INTERACTIVE" = 1 ] || die 2 "cms sign asks for the CA key, so it needs a terminal"
      [ $# -gt 0 ] || set -- dev stage prod
      cms_connect
      cms_sign "$@"
      ;;
    token)
      case "${1:-}/${2:-}" in
        dev/site | dev/draft | stage/site | stage/draft | prod/site | prod/draft) ;;
        *) die 2 "cms token takes dev, stage or prod, then site or draft" ;;
      esac
      [ "$INTERACTIVE" = 1 ] || die 2 "cms token asks for the token, so it needs a terminal"
      need_aws "$1" rw
      cms_connect
      cms_token "$1" "$2"
      ;;
    *) die 2 "cms takes ssh, status, sign, token or install" ;;
  esac
}

# ---------------------------------------------------------------- SES

ses_get() { awsx "$1" ro sesv2 get-email-identity --email-identity "$2" 2>/dev/null; }

# True when the identity (get-email-identity JSON) carries ops.sh's tag.
ses_ours() {
  [ "$(printf '%s' "$1" | jqr -r --arg k "$SES_TAG_KEY" --arg v "$SES_TAG_VALUE" \
    '[.Tags[]? | select(.Key == $k and .Value == $v)] | length')" != 0 ]
}

ses_suppressed() { awsx "$1" ro sesv2 get-suppressed-destination --email-address "$2" >/dev/null 2>&1; }

cmd_ses() {
  local action addr e st status envs
  envs=$(ses_envs)
  action=$(need_arg "${1:-}" "ses action (add, status, list, remove, unsuppress)")
  case "$action" in add | status | remove | unsuppress) ;;
    list) ;;
    *) die 2 "unknown ses action: $action" ;;
  esac
  if [ "$action" != list ]; then
    addr=$(need_arg "${2:-}" "email address")
    check_email "$addr"
  fi
  for e in $envs; do
    case "$action" in
      add)
        need_aws "$e" rw
        if st=$(ses_get "$e" "$addr"); then
          status=$(printf '%s' "$st" | jqr -r '.VerificationStatus')
          if [ "$status" = SUCCESS ]; then
            ok "AWS $e: $addr is already verified"
            continue
          fi
          # Re-creating is the only way to get a fresh link. Only for identities
          # ops.sh made: Terraform owns the owner's address, and replacing it
          # outside Terraform drifts its state.
          if ! ses_ours "$st" && [ "$FORCE" = 0 ]; then
            warn "AWS $e: $addr is $status but was not added by ops.sh; left in place (--force re-creates it)"
            continue
          fi
          awsx "$e" rw sesv2 delete-email-identity --email-identity "$addr" >/dev/null
        fi
        awsx "$e" rw sesv2 create-email-identity --email-identity "$addr" \
          --tags "Key=$SES_TAG_KEY,Value=$SES_TAG_VALUE" >/dev/null
        ok "AWS $e: verification email sent to $addr; click the link within 24 hours"
        if ses_suppressed "$e" "$addr"; then
          warn "AWS $e: $addr is on the suppression list; run: ops.sh ses unsuppress $addr --env $e"
        fi
        ;;
      status)
        need_aws "$e" ro
        if st=$(ses_get "$e" "$addr"); then
          status=$(printf '%s' "$st" | jqr -r '"\(.VerificationStatus), can receive: \(.VerifiedForSendingStatus)"')
          info "AWS $e: $status"
        else
          info "AWS $e: not an identity"
        fi
        if ses_suppressed "$e" "$addr"; then warn "AWS $e: on the suppression list"; fi
        ;;
      list)
        need_aws "$e" ro
        section "AWS $e"
        # Padded to the longest value: tabs misalign names of different lengths.
        awsx "$e" ro sesv2 list-email-identities |
          jqr -r '.EmailIdentities[] | [.IdentityName, .IdentityType, .VerificationStatus] | @tsv' |
          awk -F'\t' -v dim="$C_DIM" -v n="$C_N" '
            { name[NR] = $1; type[NR] = $2; st[NR] = $3
              if (length($1) > w1) w1 = length($1); if (length($2) > w2) w2 = length($2) }
            END {
              if (w1 < 8) w1 = 8; if (w2 < 4) w2 = 4
              printf "  %s%-*s  %-*s  %s%s\n", dim, w1, "IDENTITY", w2, "TYPE", "STATUS", n
              for (i = 1; i <= NR; i++) printf "  %-*s  %-*s  %s\n", w1, name[i], w2, type[i], st[i]
            }'
        ;;
      remove)
        need_aws "$e" rw
        if ! st=$(ses_get "$e" "$addr"); then info "AWS $e: $addr is not an identity"; continue; fi
        if ! ses_ours "$st" && [ "$FORCE" = 0 ]; then
          warn "AWS $e: $addr was not added by ops.sh; left in place (--force removes it)"
          continue
        fi
        echo "To check the 'access ended' email, remove the member on https://$e.ashutosh-pandey.com/tools/access-admin first."
        if confirm "Delete SES identity $addr from $e?"; then
          awsx "$e" rw sesv2 delete-email-identity --email-identity "$addr" >/dev/null
          ok "AWS $e: removed $addr"
        fi
        ;;
      unsuppress)
        need_aws "$e" rw
        if awsx "$e" rw sesv2 delete-suppressed-destination --email-address "$addr" >/dev/null 2>&1; then
          ok "AWS $e: removed $addr from the suppression list"
        else
          info "AWS $e: $addr was not on the suppression list"
        fi
        ;;
    esac
  done
  if [ "$action" = add ]; then
    echo "Then sign in with Google as $addr at https://<env>.ashutosh-pandey.com/tools and approve it at /tools/access-admin."
    echo "Details: docs/runbooks/nonprod-email-testing.md"
  fi
}

# ---------------------------------------------------------------- setup

# Each sign-in opens a browser only when its session is not valid; --force
# signs in anyway.
cmd_login() {
  case "${1:-all}" in
    aws) aws_login ;;
    oci) oci_login ;;
    all) aws_login && oci_login ;;
    *) die 2 "login takes aws, oci or all" ;;
  esac
}

aws_login() {
  if [ "$FORCE" = 0 ] && aws_valid prod ro; then
    ok "AWS: already signed in (SSO session personal-org)"
    return 0
  fi
  aws sso login --sso-session personal-org
}

# The security token lasts an hour but can be refreshed for up to a day, so an
# expired session often comes back with a refresh and no browser.
oci_login() {
  if [ "$FORCE" = 0 ] && oci_valid; then
    ok "Oracle: already signed in ($OCI_PROFILE)"
    return 0
  fi
  if [ "$FORCE" = 0 ] && OCI_CLI_SUPPRESS_FILE_PERMISSIONS_WARNING=True oci session refresh \
    --profile "$OCI_PROFILE" --region "$OCI_REGION" </dev/null >/dev/null 2>&1; then
    ok "Oracle: session refreshed ($OCI_PROFILE)"
  else
    OCI_CLI_SUPPRESS_FILE_PERMISSIONS_WARNING=True oci session authenticate \
      --profile-name "$OCI_PROFILE" --region "$OCI_REGION"
  fi
}

cmd_doctor() {
  FAILS=0 WARNS=0
  local t p want acct
  section "Tools"
  for t in aws oci terraform jq ssh curl; do
    if command -v "$t" >/dev/null; then ok "$t installed"; else bad "$t not installed"; fi
  done
  if [ -f "$SSH_KEY" ] && [ -f "$SSH_KEY.pub" ]; then ok "SSH key $SSH_KEY"; else bad "SSH key $SSH_KEY(.pub) missing"; fi
  section "AWS"
  for p in prod:223376380711 dev:624586968135 stage:792682047320; do
    want=${p#*:}
    profile_for "${p%%:*}" ro
    acct=$(awsx "${p%%:*}" ro sts get-caller-identity 2>/dev/null | jqr -r '.Account') || acct=''
    if [ "$acct" = "$want" ]; then
      ok "AWS $PROFILE -> $acct"
    elif [ -z "$acct" ]; then
      bad "AWS $PROFILE session not valid (ops.sh login aws)"
    else
      bad "AWS $PROFILE is account $acct, expected $want"
    fi
  done
  section "Oracle Cloud"
  if oci_valid; then
    ok "OCI session $OCI_PROFILE"
    if load_outputs; then ok "Terraform outputs ($OUTPUTS_CACHE)"; check_allowlist; else bad "cannot read the infra/vpn Terraform outputs"; fi
  else
    bad "OCI session $OCI_PROFILE expired (ops.sh login oci)"
  fi
  section "Network"
  if tcp_open "$VPN_TUNNEL_IP" 22; then info "connected to the VPN: ssh goes direct"; else info "not on the VPN: ssh goes through the Bastion"; fi
  summary
  [ "$FAILS" -eq 0 ]
}

# ---------------------------------------------------------------- menu

menu() {
  local c a
  while true; do
    local A=$C_ACC$C_B N=$C_N D=$C_DIM
    cat <<EOF

${A}╭──────────────────────────────────────────────╮${N}
${A}│${N}  ${C_B}looper ops${N}  ${D}VPN VM · CMS · SES test emails${N}  ${A}│${N}
${A}╰──────────────────────────────────────────────╯${N}

  ${C_B}VPN VM${N} ${D}(Oracle Cloud)${N}
   ${A} 1${N}  SSH into the VM
   ${A} 2${N}  Health check
   ${A} 3${N}  Health check, deep ${D}(over SSH)${N}
   ${A} 4${N}  vpn-agent logs
   ${A} 5${N}  Bastion tunnel on localhost:2222
   ${A} 6${N}  Deploy the vpn-agent
   ${A} 7${N}  Pi-hole status
   ${A} 8${N}  Pi-hole off ${D}(no ad blocking)${N}
   ${A} 9${N}  Pi-hole on
   ${A}10${N}  Install Pi-hole ${D}(copy and run setup)${N}
   ${A}11${N}  Private DNS status
   ${A}12${N}  Private DNS rotate hostname
   ${A}13${N}  Install Private DNS ${D}(copy and run setup)${N}

  ${C_B}SES test emails${N} ${D}(AWS dev and stage)${N}
   ${A}14${N}  Whitelist an email
   ${A}15${N}  Check an email's status
   ${A}16${N}  List identities
   ${A}17${N}  Remove an email
   ${A}18${N}  Clear an email's suppression

  ${C_B}Setup${N}
   ${A}19${N}  Doctor ${D}(tools, sessions, allowlist)${N}
   ${A}20${N}  Sign in ${D}(AWS + Oracle)${N}

  ${C_B}CMS server${N} ${D}(Oracle Cloud)${N}
   ${A}21${N}  Status
   ${A}22${N}  SSH into the server
   ${A}23${N}  Sign the three certificates
   ${A}24${N}  Install the server's files ${D}(copy and run setup)${N}
   ${A}25${N}  Store an API token

   ${A} q${N}  Quit

EOF
    read -r -p "${A}❯${N} " c || return 0
    ENV_ARG=both DEEP=0
    case "$c" in
      14 | 15 | 17 | 18)
        read -r -p "  AWS environment ${D}[both/dev/stage]${N} (both): " a
        ENV_ARG=${a:-both}
        ;;
    esac
    case "$c" in
      1) run cmd_ssh ;;
      2) run cmd_health ;;
      3) DEEP=1; run cmd_health ;;
      4) run cmd_logs ;;
      5) run cmd_tunnel ;;
      6) run cmd_deploy_agent ;;
      7) run cmd_pihole status ;;
      8) run cmd_pihole off ;;
      9) run cmd_pihole on ;;
      10) run cmd_pihole install ;;
      11) run cmd_dns status ;;
      12) run cmd_dns rotate ;;
      13) run cmd_dns install ;;
      14) run cmd_ses add ;;
      15) run cmd_ses status ;;
      16) run cmd_ses list ;;
      17) run cmd_ses remove ;;
      18) run cmd_ses unsuppress ;;
      19) run cmd_doctor ;;
      20) run cmd_login all ;;
      21) run cmd_cms status ;;
      22) run cmd_cms ssh ;;
      23) run cmd_cms sign ;;
      24) run cmd_cms install ;;
      25)
        read -r -p "  Instance ${D}[dev/stage/prod]${N}: " a
        read -r -p "  Token ${D}[site/draft]${N}: " b
        run cmd_cms token "$a" "$b"
        ;;
      q | Q | "") return 0 ;;
      *) echo "unknown choice: $c" ;;
    esac
  done
}

# A subshell, so a failing command (die) returns to the menu.
run() { ("$@") || echo "(exit $?)"; }

# ---------------------------------------------------------------- main

main() {
  local pos=() rest=() have_rest=0
  while [ $# -gt 0 ]; do
    case "$1" in
      --) shift; rest=("$@"); have_rest=1; break ;;
      -y | --yes) YES=1 ;;
      -n | --no-input) INTERACTIVE=0 ;;
      --force) FORCE=1 ;;
      --refresh) REFRESH=1 ;;
      --deep) DEEP=1 ;;
      --env) ENV_ARG=${2:?--env needs dev, stage or both (AWS account)}; shift ;;
      --env=*) ENV_ARG=${1#--env=} ;;
      --via) VIA=${2:?--via needs auto, vpn or bastion}; shift ;;
      --via=*) VIA=${1#--via=} ;;
      --port) PORT=${2:?--port needs a number}; shift ;;
      --port=*) PORT=${1#--port=} ;;
      -h | --help) pos=(help); break ;;
      -*) die 2 "unknown option: $1 (see: ops.sh help)" ;;
      *) pos+=("$1") ;;
    esac
    shift
  done

  if [ ${#pos[@]} -eq 0 ]; then
    if [ "$have_rest" = 1 ]; then pos=(ssh)
    elif [ "$INTERACTIVE" = 1 ]; then menu; return 0
    else usage >&2; exit 2
    fi
  fi

  local cmd=${pos[0]}
  case "$cmd" in
    help) usage ;;
    ssh) cmd_ssh ${rest[@]+"${rest[@]}"} ;;
    health) cmd_health ;;
    logs) cmd_logs "${pos[1]:-}" ;;
    tunnel) cmd_tunnel ;;
    deploy-agent) cmd_deploy_agent ;;
    pihole) cmd_pihole "${pos[1]:-}" ;;
    dns) cmd_dns "${pos[1]:-}" ;;
    cms)
      if [ "$have_rest" = 1 ]; then cmd_cms "${pos[1]:-}" "${rest[@]}"; else cmd_cms "${pos[@]:1}"; fi
      ;;
    ses) cmd_ses "${pos[1]:-}" "${pos[2]:-}" ;;
    doctor) cmd_doctor ;;
    login) cmd_login "${pos[1]:-}" ;;
    *) die 2 "unknown command: $cmd (see: ops.sh help)" ;;
  esac
}

main "$@"
