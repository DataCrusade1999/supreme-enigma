#!/usr/bin/env bash
# Restarts Strapi, which makes it read its parameters again: for a new API token
# (ops.sh cms token). Never while a copy, a restore or an update is at work.
# shellcheck source=infra/cms/server/instance/cms-lib.sh
. "$(dirname "$0")/cms-lib.sh"

lock "${LOCK_SECONDS:-300}" || die "another operation is still running: try again when it is done"
settled
restart
healthy || die "it doesn't get healthy after the restart"
say "restarted"
