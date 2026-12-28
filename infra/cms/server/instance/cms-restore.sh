#!/usr/bin/env bash
# Puts the newest backup in place of this instance's database. The database it replaces
# stays in ~/state/replaced/ until the next restore, as it is: it may be damaged.
# shellcheck source=infra/cms/server/instance/cms-lib.sh
. "$(dirname "$0")/cms-lib.sh"

[ -n "${BACKUP_BUCKET:-}" ] || die "only production is backed up"
lock 900 || die "another operation has been running for 15 minutes"
settled
"$here/cms-credentials.sh"
dir=$(mktemp -d "$state/restore.XXXXXX")
trap 'rm -rf "$dir"' EXIT
key=$(tool latest-backup "$dir/cms.db.gz")
gunzip "$dir/cms.db.gz" || die "$key is damaged"
tool check "$dir/cms.db"

trap 'rm -rf "$dir"; start || true' EXIT
stop
rm -rf "$state/replaced"
mkdir "$state/replaced"
for file in "$db" "$db-wal" "$db-journal"; do
  if [ -e "$file" ]; then cp "$file" "$state/replaced/"; fi
done
replace_database "$dir/cms.db"
start
healthy || die "$key is in place, but Strapi doesn't get healthy"
say "restored $key"
