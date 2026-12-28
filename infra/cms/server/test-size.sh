#!/usr/bin/env bash
# The server gets these files at first boot, in Oracle's user data, which is 32,000 bytes at
# most. They may use 24,000 of it; the rest is for the network, SSH and accounts (stage 4 of
# #671). Counted as Terraform sends them: each file as gzip in base64.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
total=0
while read -r file; do
  size=$(tr -d '\r' <"$file" | gzip -9 | base64 -w0 | wc -c)
  printf '%6d  %s\n' "$size" "${file#"$here"/}"
  total=$((total + size))
done < <(
  find "$here" -maxdepth 1 -name '*.sh' ! -name 'test-*'
  find "$here/instance" "$here/caddy" -type f ! -name 'check-*'
  echo "$here/../../vpn/agent/requirements.txt"
)
echo "$total of 24000 bytes"
[ "$total" -lt 24000 ]
