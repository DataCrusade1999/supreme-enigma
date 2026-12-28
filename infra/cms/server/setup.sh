#!/usr/bin/env bash
# Sets up the CMS server: Caddy, and an instance for each /etc/cms/cms-<instance>.env.
# Run by root at first boot, and again after a change to these files. It can run any number
# of times: it replaces programs, scripts and units, and never a key, a database or state.
#
# Before the first run, /etc/cms holds (written by Terraform's first-boot data, #671):
#   caddy.env           VPN_PRIVATE_IP
#   cms-<instance>.env  INSTANCE, PORT, BRANCH, SIGNERS, MEDIA_BUCKET, MEDIA_URL,
#                       TRUST_ANCHOR_ARN, PROFILE_ARN, ROLE_ARN, and BACKUP_BUCKET for prod
# After it, each instance waits for its certificate: ~/aws/csr.pem goes to
# infra/vpn/scripts/sign-vm-cert.sh, and the answer to ~/aws/cert.pem.
# Usage: setup.sh <directory with these files and requirements.txt>
set -euo pipefail

src=$(cd "${1:?usage: setup.sh <directory>}" && pwd)
[ "$(id -u)" = 0 ] || { echo "setup.sh: run it as root" >&2; exit 2; }
cd /
umask 022

if command -v dnf >/dev/null; then
  dnf -q install -y podman skopeo jq openssl tar python3.12
fi
bash "$src/install-tools.sh" /usr/local/bin

install -d /opt/cms/instance /opt/cms/units
install -m 0755 "$src/cms-copy.sh" /opt/cms/
install -m 0755 "$src"/instance/*.sh /opt/cms/instance/
install -m 0644 "$src/instance/cms-tool.py" "$src/instance/cms.container" /opt/cms/instance/
[ -x /opt/cms/venv/bin/python ] || python3.12 -m venv /opt/cms/venv
/opt/cms/venv/bin/pip install --quiet --disable-pip-version-check --no-cache-dir --require-hashes -r "$src/requirements.txt"
# User units, for whichever user enables them.
install -m 0644 "$src"/instance/units/* /etc/systemd/user/

id caddy >/dev/null 2>&1 || useradd --system --home-dir /var/lib/caddy --shell /sbin/nologin caddy
install -d /etc/caddy
install -m 0644 "$src/caddy/Caddyfile" "$src/caddy/site.caddy" "$src/caddy/tls.caddy" /etc/caddy/
install -m 0644 "$src/caddy/caddy.service" /etc/systemd/system/

# /run is empty after every boot, and systemd-tmpfiles fills it again from this list. An
# instance writes its tokens; of the others, only Caddy can read them.
tmpfiles=$(mktemp)
trap 'rm -f "$tmpfiles"' EXIT
printf 'd /run/cms 0755 root root\nd /run/cms-tokens 0755 root root\n' >"$tmpfiles"

users=()
for env in /etc/cms/cms-*.env; do
  user=$(basename "$env" .env)
  instance=${user#cms-}
  case "$instance" in
    dev) uid=2001 cpu=50 memory=1200M ;;
    stage) uid=2002 cpu=50 memory=1200M ;;
    prod) uid=2003 cpu=200 memory=2G ;;
    *) echo "setup.sh: no such instance: $instance" >&2; exit 2 ;;
  esac
  users+=("$user")
  id "$user" >/dev/null 2>&1 || useradd --uid "$uid" --create-home --home-dir "/home/$user" --shell /sbin/nologin "$user"
  chmod 0700 "/home/$user"
  # As the user, so that root follows no link planted in a home directory.
  runuser -u "$user" -- bash -euc '
    umask 077
    cd "$1"
    mkdir -p data state aws .config/containers/systemd
    [ -s aws/key.pem ] || openssl ecparam -name prime256v1 -genkey -noout -out aws/key.pem
    [ -s aws/csr.pem ] || openssl req -new -key aws/key.pem -subj "/CN=$2" -out aws/csr.pem
  ' _ "/home/$user" "$user"

  cat >>"$tmpfiles" <<TMPFILES
d /run/cms/$user 0700 $user $user
d /run/cms/$user/aws 0700 $user $user
d /run/cms-tokens/$instance 2750 $user caddy
TMPFILES
  # On the slice, because these compare and cap the instances with one another.
  install -d "/etc/systemd/system/user-$uid.slice.d"
  printf '[Slice]\nCPUWeight=%s\nMemoryMax=%s\n' "$cpu" "$memory" >"/etc/systemd/system/user-$uid.slice.d/cms.conf"
done
install -m 0644 "$tmpfiles" /etc/tmpfiles.d/cms.conf
systemd-tmpfiles --create /etc/tmpfiles.d/cms.conf
if command -v restorecon >/dev/null; then restorecon -RF /opt/cms /etc/caddy /etc/cms /usr/local/bin; fi

systemctl daemon-reload
systemctl enable --quiet caddy.service
systemctl restart caddy.service
for user in "${users[@]}"; do
  # Lingering starts the user's units at boot, with nobody signed in.
  loginctl enable-linger "$user"
  runtime=/run/user/$(id -u "$user")
  for _ in $(seq 50); do [ -S "$runtime/systemd/private" ] && break; sleep 0.2; done
  timers=(cms-credentials.timer cms-update.timer)
  if grep -q '^BACKUP_BUCKET=.' "/etc/cms/$user.env"; then timers+=(cms-backup.timer); fi
  runuser -u "$user" -- env XDG_RUNTIME_DIR="$runtime" systemctl --user daemon-reload
  runuser -u "$user" -- env XDG_RUNTIME_DIR="$runtime" systemctl --user enable --quiet --now "${timers[@]}"
done
