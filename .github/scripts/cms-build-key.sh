#!/usr/bin/env bash
# The build key of a commit's CMS image (#798): a hash of everything that shapes the
# image, which is the cms/ tree and cms.yml. It is the same on every branch when their
# contents are, so the image that dev built keeps its key through each promotion.
# Changing what is hashed gives every branch a new key, and no run starts for a change
# to this file alone on a push, so change cms/ or cms.yml in the same push.
# Usage: cms-build-key.sh <commit>
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows rewrites <commit>:<path> otherwise.

tree=$(git rev-parse --verify --quiet "$1:cms")
workflow=$(git rev-parse --verify --quiet "$1:.github/workflows/cms.yml")
printf '%s\n%s\n' "$tree" "$workflow" | sha256sum | cut -d' ' -f1
