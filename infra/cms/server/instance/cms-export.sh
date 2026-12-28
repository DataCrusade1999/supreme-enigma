#!/usr/bin/env bash
# Writes this instance's content and pictures to stdout as a tar file, for cms-copy.sh.
# shellcheck source=infra/cms/server/instance/cms-lib.sh
. "$(dirname "$0")/cms-lib.sh"

lock 900 || die "another operation has been running for 15 minutes"
trap 'rm -rf "$HOME/data/export"' EXIT
export_data content,files
tar -cf - -C "$HOME/data/export" .
