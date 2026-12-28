#!/usr/bin/env bash
# Copies production's database to S3. A timer runs it every night; cms-update.sh does the
# same before each update.
# shellcheck source=infra/cms/server/instance/cms-lib.sh
. "$(dirname "$0")/cms-lib.sh"

[ -n "${BACKUP_BUCKET:-}" ] || die "only production is backed up"
lock 900 || die "another operation has been running for 15 minutes"
"$here/cms-credentials.sh"
key=$(backup)
say "saved $key"
