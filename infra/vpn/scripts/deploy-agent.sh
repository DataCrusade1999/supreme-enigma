#!/usr/bin/env bash
# Copy the vpn-agent code to the VM, reinstall its dependencies and restart it.
# Usage: [SSH_OPTS="-p 2222"] deploy-agent.sh <ssh-target>
# Examples: deploy-agent.sh opc@10.66.66.1
#           SSH_OPTS="-p 2222" deploy-agent.sh opc@localhost   (Bastion tunnel)
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "usage: [SSH_OPTS=\"-p 2222\"] $0 <ssh-target>" >&2
  exit 2
fi
target="$1"

agent="$(cd "$(dirname "$0")/../agent" && pwd)"

# The ${arr[@]+...} expansions keep an empty array from failing under set -u on bash 3.2 (macOS).
# Word splitting of SSH_OPTS is intended. scp takes -P for the port where ssh
# takes -p, so build each tool's options from the same variable.
# shellcheck disable=SC2206
ssh_opts=(${SSH_OPTS:-})
scp_opts=()
i=0
while [ $i -lt ${#ssh_opts[@]} ]; do
  if [ "${ssh_opts[$i]}" = "-p" ]; then
    scp_opts+=(-P "${ssh_opts[$((i + 1))]:?-p needs a port}")
    i=$((i + 2))
  else
    scp_opts+=("${ssh_opts[$i]}")
    i=$((i + 1))
  fi
done

stage="vpn-agent-stage.$$"
ssh ${ssh_opts[@]+"${ssh_opts[@]}"} "$target" "rm -rf $stage && mkdir $stage"
scp ${scp_opts[@]+"${scp_opts[@]}"} "$agent"/vpn_agent/*.py "$agent/requirements.txt" "$target:$stage/"

# The install runs as root; the staging dir is removed whether or not it succeeds.
# shellcheck disable=SC2087 # $stage is filled in here; \$f is left for the server
ssh ${ssh_opts[@]+"${ssh_opts[@]}"} "$target" "bash -s" <<REMOTE
set -euo pipefail
trap 'rm -rf $stage' EXIT
# A Windows checkout may have CRLF line endings; the VM wants LF (as Terraform ships it).
sed -i 's/\r$//' $stage/*.py $stage/requirements.txt
sudo install -d -m 0755 -o root -g root /opt/vpn-agent/vpn_agent
sudo install -m 0644 -o root -g root $stage/requirements.txt /opt/vpn-agent/requirements.txt
for f in $stage/*.py; do
  sudo install -m 0644 -o root -g root "\$f" /opt/vpn-agent/vpn_agent/
done
sudo /opt/vpn-agent/venv/bin/pip install --no-cache-dir --require-hashes -r /opt/vpn-agent/requirements.txt
sudo restorecon -R /opt/vpn-agent
sudo systemctl restart vpn-agent
if ! sudo test -e /var/lib/vpn-agent/cert.pem; then
  echo 'vpn-agent is waiting for its certificate (no cert.pem yet); see First certificate in the runbook.'
else
  systemctl is-active vpn-agent
fi
REMOTE
