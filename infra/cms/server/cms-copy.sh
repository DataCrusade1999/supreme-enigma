#!/usr/bin/env bash
# Copies production's content and pictures to dev or stage. Run by root on the server.
# Production is only read. The target loses its own content and pictures, but keeps its
# users and API tokens. cms-import.sh refuses when the content types differ, which they do
# while a change to them is on its way to production.
# Root only connects the two: it opens no file that an instance can write, because a link
# planted there would make root change something else.
# Usage: cms-copy.sh <dev|stage>
set -euo pipefail

target=${1:-}
case "$target" in
  dev | stage) ;;
  *) echo "usage: cms-copy.sh <dev|stage>" >&2; exit 2 ;;
esac
[ "$(id -u)" = 0 ] || { echo "cms-copy.sh: run it as root" >&2; exit 2; }
cd /

as() { # <instance> <script> [arguments]
  local user=cms-$1 script=/opt/cms/instance/$2
  shift 2
  # Not runuser: it stays in between, and two seconds after a signal it kills the script,
  # which may be putting the database back.
  setpriv --reuid "$user" --regid "$user" --init-groups env -i PATH=/usr/local/bin:/usr/bin:/bin HOME="/home/$user" "$script" "$@"
}
# shellcheck source=/dev/null
prod_media_url=$(. /etc/cms/cms-prod.env && echo "${MEDIA_URL:?}")

as prod cms-export.sh | as "$target" cms-import.sh "$prod_media_url"
