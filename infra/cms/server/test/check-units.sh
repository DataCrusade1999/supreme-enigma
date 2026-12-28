#!/usr/bin/env bash
# Checks in Oracle Linux 9, which the server runs, what the Ubuntu runner can't show: that
# its podman and systemd accept the unit files, and that the pinned programs run there.
# Usage: check-units.sh   (from the runner; it starts the container itself)
set -euo pipefail

here=$(cd "$(dirname "$0")/.." && pwd)
if [ "${1:-}" != inside ]; then
  exec docker run --rm -v "$here:/src:ro" oraclelinux:9 bash /src/test/check-units.sh inside
fi

dnf -q install -y podman skopeo jq systemd python3.12 >/dev/null
podman --version
bash "$here/install-tools.sh" /usr/local/bin
caddy version
cosign version 2>&1 | grep GitVersion
aws_signing_helper version

install -d /opt/cms /units
cp -r "$here/instance" /opt/cms/
chmod +x /opt/cms/instance/*.sh
digest=sha256:$(printf x | sha256sum | cut -d' ' -f1)
sed -e "s|@IMAGE@|ghcr.io/datacrusade1999/bgm-looper-cms@$digest|" -e 's|@PORT@|13371|' "$here/instance/cms.container" >/units/cms.container
QUADLET_UNIT_DIRS=/units /usr/libexec/podman/quadlet -dryrun -user >/tmp/out 2>&1 || { cat /tmp/out; exit 1; }
if grep -iE 'unsupported|error|warn' /tmp/out; then exit 1; fi
sed -n '/^---cms.service---/,$p' /tmp/out | sed 1d >/tmp/cms.service
for expected in "bgm-looper-cms@$digest" '--publish 127.0.0.1:13371:1337' '--read-only' '--cap-drop all' '--security-opt=no-new-privileges' \
  '--userns keep-id:uid=1000,gid=1000' '--pull never'; do
  grep -qF -- "$expected" /tmp/cms.service || { echo "not in the service: $expected"; cat /tmp/cms.service; exit 1; }
done

id caddy >/dev/null 2>&1 || useradd --system caddy
# It wants a place for user units to run, which a container without a session hasn't.
XDG_RUNTIME_DIR=$(mktemp -d)
export XDG_RUNTIME_DIR
systemd-analyze verify --user --man=no /tmp/cms.service "$here"/instance/units/*
systemd-analyze verify --man=no "$here/caddy/caddy.service"
echo "podman and systemd accept every unit"
