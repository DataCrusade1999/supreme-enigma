#!/usr/bin/env bash
# Print one Parameter Store value: read-secret /vpn/<name>. Run as root; it reads as the
# agent, whose AWS role may read only /vpn/*. setup.sh installs it as
# /usr/local/sbin/read-secret, for pihole/setup.sh too. It is here, not in pihole/,
# because cloud-init embeds pihole/ and user_data is nearly at its size limit.
set -euo pipefail

runuser -u vpn-agent -- env HOME=/var/lib/vpn-agent AWS_CONFIG_FILE=/etc/vpn-agent/aws-config \
  /opt/vpn-agent/venv/bin/python -Ic 'import boto3, sys
print(boto3.client("ssm").get_parameter(Name=sys.argv[1], WithDecryption=True)["Parameter"]["Value"], end="")' "${1:?usage: read-secret /vpn/<name>}"
