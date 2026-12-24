#!/usr/bin/env bash
# The build key of a commit's Lambda image (#670): a hash of everything that shapes the
# image, which is the lambda/ tree and deploy.yml. It is the same on every branch when
# their contents are, while a promotion's merge commit has a SHA of its own.
# Changing what is hashed gives every branch a new key, and no deploy runs for a change
# to this file alone, so change lambda/ or deploy.yml in the same push.
# Usage: lambda-build-key.sh <commit>
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows rewrites <commit>:<path> otherwise.

tree=$(git rev-parse --verify --quiet "$1:lambda")
workflow=$(git rev-parse --verify --quiet "$1:.github/workflows/deploy.yml")
printf '%s\n%s\n' "$tree" "$workflow" | sha256sum | cut -d' ' -f1
