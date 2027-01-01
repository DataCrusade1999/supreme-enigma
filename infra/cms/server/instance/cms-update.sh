#!/usr/bin/env bash
# Follows this instance's branch tag: when it points at a new image, checks the signatures,
# saves the database, moves over, and goes back if the new image doesn't get healthy.
# A timer runs it every 5 minutes. State, in ~/state:
#   current   the digest that runs
#   refused   the last digest that didn't work; not tried again until the tag moves
#   pending/  exists while a new image is on trial: `to`, `from` and the database before it
#   previous/ the last known good image's digest (`from`) and its database: what `pending`
#             was, after a good trial
# shellcheck source=infra/cms/server/instance/cms-lib.sh
. "$(dirname "$0")/cms-lib.sh"

lock 0 || { say "another operation is running"; exit 0; }

IMAGE=${IMAGE:-ghcr.io/datacrusade1999/bgm-looper-cms}
identity=https://github.com/DataCrusade1999/supreme-enigma/.github/workflows/cms.yml@refs/heads
container=$HOME/.config/containers/systemd/cms.container
current=$(cat "$state/current" 2>/dev/null || true)

unit_for() { sed -e "s|@IMAGE@|$IMAGE@$1|" -e "s|@PORT@|$PORT|" "$here/cms.container"; } # <digest>
use_image() { # <digest>
  unit_for "$1" >"$container.new"
  mv "$container.new" "$container"
  systemctl --user daemon-reload
}

# An image takes 2 GB of the disk that all instances share, so each keeps two at most: the
# one that runs, and the last known good one or the one on trial. Deletes the others;
# podman refuses to delete one that runs.
keep_only() { # [digest]...
  local keep="" id digest
  for digest in "$@"; do
    keep+=" $(podman image inspect --format '{{.Id}}' "$IMAGE@$digest" 2>/dev/null 9>&- || true)"
  done
  for id in $(podman images --quiet --no-trunc 9>&- | sort -u); do
    [[ " $keep " == *" ${id#sha256:} "* ]] || podman rmi "$id" >/dev/null 9>&- || say "couldn't delete image $id"
  done
}

# Decides about the image on trial, also after a crash in the middle of an update.
finish() {
  local from to
  to=$(<"$state/pending/to")
  from=$(<"$state/pending/from")
  if healthy; then
    echo "$to" >"$state/current"
    rm -rf "$state/previous"
    if [ -n "$from" ]; then mv "$state/pending" "$state/previous"; else rm -rf "$state/pending"; fi
    say "now on $to"
    return
  fi
  journalctl --user -u cms.service -n 30 --no-pager >&2 || true
  stop
  if [ -z "$from" ]; then
    echo "$to" >"$state/refused"
    rm -rf "$state/pending"
    keep_only
    die "$to doesn't get healthy, and there is no earlier image to go back to"
  fi
  # The new image may have changed the database, which the old one can't undo.
  if [ -e "$state/pending/cms.db" ]; then replace_database "$state/pending/cms.db"; fi
  use_image "$from"
  start || true
  # If the old image is down as well, the fault is somewhere else: try the new one again.
  if healthy; then
    echo "$to" >"$state/refused"
    keep_only "$from"
  fi
  rm -rf "$state/pending"
  die "$to doesn't get healthy: went back to $from"
}

if [ -d "$state/pending" ]; then
  # That run may have died before the new image was in place, or while going back.
  use_image "$(<"$state/pending/to")"
  restart || true
  finish
  exit 0
fi

# setup.sh has brought another cms.container.
if [ -n "$current" ] && ! unit_for "$current" | cmp -s - "$container"; then
  use_image "$current"
  restart || true
  healthy || die "it doesn't get healthy with the new cms.container"
  say "runs with the new cms.container"
fi

digest=$(skopeo inspect --no-tags --format '{{.Digest}}' "docker://$IMAGE:$BRANCH")
[[ $digest =~ ^sha256:[0-9a-f]{64}$ ]] || die "the registry's answer is not a digest"
if [ "$digest" = "$current" ] || [ "$digest" = "$(cat "$state/refused" 2>/dev/null || true)" ]; then exit 0; fi

# By digest from here on, so nothing that moves the tag matters any more.
for branch in $SIGNERS; do
  cosign verify "$IMAGE@$digest" --certificate-identity "$identity/$branch" \
    --certificate-oidc-issuer https://token.actions.githubusercontent.com >/dev/null ||
    die "$digest has no signature from $branch: not using it"
done

# Before the first image that works there is nothing to save.
if [ -n "${BACKUP_BUCKET:-}" ] && [ -n "$current" ] && [ -e "$db" ]; then
  "$here/cms-credentials.sh"
  backup >/dev/null || die "no backup, so no update"
fi

# Makes room. The last known good image goes unless it is the new one, but `previous` stays
# until another update works: its image can be pulled again, its database can't.
podman rm --force --ignore cms-copy >/dev/null 9>&-
keep_only "$current" "$digest" # the new one is here already if an earlier run got this far
podman pull --quiet "$IMAGE@$digest" >/dev/null 9>&-
# The container's user isn't the one the image's files belong to, so podman copies them all
# the first time. That takes a minute or more on this disk, so not while Strapi is stopped.
podman create --name cms-copy --pull=never --userns=keep-id:uid=1000,gid=1000 "$IMAGE@$digest" >/dev/null 9>&-
podman rm cms-copy >/dev/null 9>&-

rm -rf "$state/pending.new"
mkdir "$state/pending.new"
echo "$digest" >"$state/pending.new/to"
echo "$current" >"$state/pending.new/from"
if [ -n "$current" ]; then
  # Whatever fails until the new image is in place, the old one has to run again.
  trap 'start || true' EXIT
  stop
  if [ -e "$db" ]; then tool snapshot "$db" "$state/pending.new/cms.db"; fi
fi
mv "$state/pending.new" "$state/pending"
use_image "$digest"
trap - EXIT
start || true
finish
