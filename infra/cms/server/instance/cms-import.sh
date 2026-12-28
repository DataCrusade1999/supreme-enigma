#!/usr/bin/env bash
# Replaces this instance's content and pictures with an export from another, read from
# stdin, for cms-copy.sh. Refused if the content types differ: `strapi import --force`
# would drop whatever doesn't fit without a word. This instance's users and API tokens
# stay, because Strapi's import leaves them alone.
# If anything fails, or this is cut off, the database from before is put back. Pictures that
# the import had already deleted are not, but the bucket keeps old versions and another copy
# brings new ones.
# Usage: cms-import.sh <the other instance's MEDIA_URL>
# shellcheck source=infra/cms/server/instance/cms-lib.sh
. "$(dirname "$0")/cms-lib.sh"

old=${1:?usage: cms-import.sh <MEDIA_URL>}
[ "$INSTANCE" != prod ] || die "nothing is ever imported into production"
lock 900 || die "another operation has been running for 15 minutes"
settled
IMAGE=${IMAGE:-ghcr.io/datacrusade1999/bgm-looper-cms}
own=$HOME/data/export
new=$HOME/data/import
before=$state/before-import.db

undo() {
  trap '' HUP INT TERM PIPE
  podman rm --force --ignore cms-import >/dev/null 2>&1 9>&- || true
  stop || true
  replace_database "$before"
  rm -rf "$before" "$own" "$new"
  start || true
  say "the import failed: the database is back as it was" || true
}

# Only a power cut or a kill gets here without undo having run.
if [ -e "$before" ]; then
  undo
  trap - HUP INT TERM PIPE
  healthy || die "it doesn't get healthy with the database from before the last copy"
fi
trap 'rm -rf "$own" "$new"' EXIT
rm -rf "$new"
mkdir "$new"
tar -xf - -C "$new" || die "the export didn't arrive whole"

export_data config
schemas() { cat "$1"/schemas/*.jsonl | jq -cS . | sort; }
theirs=$(schemas "$new")
ours=$(schemas "$own")
if [ "$theirs" != "$ours" ]; then
  say "the content types differ, so nothing was copied:"
  diff <(echo "$theirs") <(echo "$ours") | sed -nE 's/^[<>] //p' | jq -r '.uid // "?"' | sort -u | sed 's/^/  /' >&2
  exit 1
fi

# Import gives each picture this instance's address. Addresses inside text stay as they
# are, so those are replaced here.
find "$new/entities" -name '*.jsonl' -exec sed -i "s|${old//./\\.}|$MEDIA_URL|g" {} +

trap 'rm -rf "$own" "$new"; start || true' EXIT
stop
rm -f "$before.new"
tool snapshot "$db" "$before.new"
mv "$before.new" "$before"
trap undo EXIT
if podman run --rm --name cms-import --pull=never --read-only --cap-drop=all --security-opt=no-new-privileges \
  --userns=keep-id:uid=1000,gid=1000 --env-file "$run/env" -v "$HOME/data:/data:Z" -v "$run/aws:/run/aws:ro,z" \
  "$IMAGE@$(<"$state/current")" node_modules/.bin/strapi import --force --only content,files -f /data/import >&2 9>&-; then
  start || true
  if healthy; then
    trap 'rm -rf "$own" "$new"' EXIT
    rm -f "$before"
    say "content replaced"
    exit 0
  fi
fi
exit 1
