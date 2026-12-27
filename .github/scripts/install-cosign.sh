#!/usr/bin/env bash
# Installs cosign on an x86-64 runner. sigstore/cosign-installer isn't on the repo's
# action allowlist, and Dependabot doesn't see this version: bump it by hand, with the
# checksum from the release's cosign_checksums.txt. deploy.yml pins the same version.
set -euo pipefail

version=v3.1.7
sha256=51c91de4d1a42872db0067b48518175e8cb08f6c1d53c21bdc8cb1c552f53afe

curl -fsSL --retry 3 -o "$RUNNER_TEMP/cosign" "https://github.com/sigstore/cosign/releases/download/$version/cosign-linux-amd64"
echo "$sha256  $RUNNER_TEMP/cosign" | sha256sum --check
sudo install -m 0755 "$RUNNER_TEMP/cosign" /usr/local/bin/cosign
