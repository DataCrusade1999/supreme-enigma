#!/usr/bin/env bash
# Installs the CMS server's programs that Oracle Linux doesn't have, or has too old:
# Caddy, cosign and AWS's signing helper. Each is pinned here by checksum, taken from the
# project's own release; Dependabot doesn't see them. Keep cosign the same as in
# .github/scripts/install-cosign.sh.
# Usage: install-tools.sh <directory> [caddy|cosign|aws_signing_helper]...
set -euo pipefail

dir=${1:?usage: install-tools.sh <directory> [program]...}
shift
[ $# -gt 0 ] || set -- caddy cosign aws_signing_helper
[ "$(uname -m)" = aarch64 ] || { echo "install-tools.sh: only for ARM (aarch64)" >&2; exit 2; }

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# A file reaches <directory> only after its checksum matches.
fetch() { # <url> <checksum program> <checksum>
  curl -fsSL --proto '=https' --retry 3 -o "$tmp/download" "$1"
  echo "$3  $tmp/download" | "$2" --check --quiet
}

for program in "$@"; do
  case "$program" in
    caddy)
      fetch https://github.com/caddyserver/caddy/releases/download/v2.11.9/caddy_2.11.9_linux_arm64.tar.gz sha512sum \
        9e5e76d7888542924de2c25353ae87c5f77e2a22c5b1198633cae13688922282e05383d142599205c88d8d80eee5e967d291214d7abce4835329a191b20dd6e0
      tar -xzf "$tmp/download" -C "$tmp" caddy
      ;;
    cosign)
      fetch https://github.com/sigstore/cosign/releases/download/v3.1.7/cosign-linux-arm64 sha256sum \
        c84ae4e7cf6e53144927a255cc74f160d737d916332d2e78eec681ec33b90977
      mv "$tmp/download" "$tmp/cosign"
      ;;
    aws_signing_helper) # the same as in infra/vpn/locals.tf
      fetch https://rolesanywhere.amazonaws.com/releases/1.8.6/Aarch64/Linux/Amzn2023/aws_signing_helper sha256sum \
        b8a1800a9f483674a376170e1eabc0796a4ad3b7ac048670de9346975e9925dc
      mv "$tmp/download" "$tmp/aws_signing_helper"
      ;;
    *) echo "install-tools.sh: no such program: $program" >&2; exit 2 ;;
  esac
  install -m 0755 "$tmp/$program" "$dir/$program"
done
