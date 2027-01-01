#!/usr/bin/env bash
# Waits until a branch's CMS instance runs the image of the checked-out commit (#873).
# The instance pulls its image itself, so nothing else here would notice that it didn't.
# When the branch already has another image, that one's own run does the check, as with
# the tag in cms.yml.
# Usage: cms-rollout.sh <dev|stage|main>
set -euo pipefail

branch=${1:-}
case $branch in
  main) url=https://cms.ashutosh-pandey.com/api/version ;;
  dev | stage) url=https://cms.$branch.ashutosh-pandey.com/api/version ;;
  *)
    echo "usage: cms-rollout.sh <dev|stage|main>" >&2
    exit 2
    ;;
esac
build_key=$(dirname "$0")/cms-build-key.sh
key=$(bash "$build_key" HEAD)
end=$((SECONDS + ${ROLLOUT_SECONDS:-900}))

while :; do
  got=$(curl -fsS -m 10 "$url" | jq -r '.build') || got=""
  # The server's answer goes into the log, so only as what it should be.
  [[ $got =~ ^[0-9a-f]{64}$ ]] || got="no build key"
  if [ "$got" = "$key" ]; then
    echo "$url runs $key."
    exit 0
  fi
  if git fetch --quiet --depth=1 origin "$branch"; then
    head_key=$(bash "$build_key" FETCH_HEAD)
    if [ "$head_key" != "$key" ]; then
      echo "::notice::Not checked: $branch has moved on to build key $head_key, whose own run checks it."
      exit 0
    fi
  fi
  if [ "$SECONDS" -ge "$end" ]; then
    echo "::error::$url answers $got, not build key $key. See \"An instance doesn't start\" in docs/runbooks/cms.md."
    exit 1
  fi
  sleep "${ROLLOUT_PAUSE:-20}"
done
