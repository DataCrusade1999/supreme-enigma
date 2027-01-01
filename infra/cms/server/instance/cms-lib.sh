# shellcheck shell=bash
# Shared by the scripts beside it. They run as one instance's user (cms-dev, cms-stage or
# cms-prod), whose settings are in /etc/cms/<user>.env.
set -euo pipefail
# `sudo runuser` leaves /usr/local/bin out, and aws_signing_helper and cosign are there.
export PATH=/usr/local/bin:$PATH

user=$(id -un)
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
set -a
# shellcheck source=/dev/null
. "${CMS_ETC:-/etc/cms}/$user.env"
set +a
: "${INSTANCE:?}" "${PORT:?}"

run=${CMS_RUN:-/run/cms}/$user
db=$HOME/data/cms.db
state=$HOME/state
export AWS_CREDENTIALS_FILE=$run/aws/credentials.json
# A shell from runuser or cron has no session, and systemctl needs to know where it is.
export XDG_RUNTIME_DIR=${XDG_RUNTIME_DIR:-/run/user/$(id -u)}

say() { echo "$user: $*" >&2; }
die() { say "$*"; exit 1; }
tool() { "${CMS_PYTHON:-/opt/cms/venv/bin/python}" -I "$here/cms-tool.py" "$@"; }

# One update, backup, restore or copy at a time. $1: seconds to wait for another to end.
lock() {
  exec 9>"$state/lock"
  flock -w "$1" 9 || return 1
}

# Refuses while an image is on trial: if it fails, the database from before the trial comes
# back, and would replace whatever was done meanwhile.
settled() {
  [ ! -d "$state/pending" ] || die "an update is unfinished: try again in 5 minutes"
}

healthy() {
  local end=$((SECONDS + ${HEALTH_SECONDS:-120}))
  until [ "$(curl -s -o /dev/null -m 5 -w '%{http_code}' "http://127.0.0.1:$PORT/_health")" = 204 ]; do
    [ "$SECONDS" -lt "$end" ] || return 1
    sleep 2
  done
}

start() { systemctl --user start cms.service; }
restart() { systemctl --user restart cms.service; }
stop() { systemctl --user stop cms.service; }

# Puts a database in place of the instance's own, which must be stopped.
replace_database() { # <file>
  cp "$1" "$db.new"
  rm -f "$db-wal" "$db-shm" "$db-journal"
  mv "$db.new" "$db"
}

# A consistent copy of the database while the instance runs, sent to S3.
backup() {
  local dir
  dir=$(mktemp -d "$state/backup.XXXXXX")
  if tool snapshot "$db" "$dir/cms.db" && gzip "$dir/cms.db" && tool backup "$dir/cms.db.gz"; then
    rm -rf "$dir"
  else
    rm -rf "$dir"
    return 1
  fi
}

# Strapi's export of this running instance, to ~/data/export. The content types are part of
# every export, so `config` is the quick way to get only those.
export_data() { # <content,files|config>
  rm -rf "$HOME/data/export"
  "$here/cms-credentials.sh"
  podman exec cms node_modules/.bin/strapi export --no-encrypt --format dir --only "$1" -f /data/export >&2
}
