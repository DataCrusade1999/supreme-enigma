#!/usr/bin/env bash
# The CMS server's first boot, run once by cloud-init. SSH comes first, so that whatever
# fails later can be repaired: scripts/ops.sh cms install runs setup.sh again.
set -euo pipefail

# SSH from the Bastion's subnet. network.tf lets in only the Bastion itself; here the whole
# subnet, because a Bastion made again has another address and would be locked out.
# Strapi's own ports listen on the loopback address only.
firewall-cmd --permanent --zone=public --add-rich-rule="rule family=ipv4 source address=10.0.0.0/24 service name=ssh accept"
firewall-cmd --permanent --zone=public --add-port=443/tcp
for service in ssh cockpit; do
  if firewall-cmd --permanent --zone=public --query-service="$service"; then
    firewall-cmd --permanent --zone=public --remove-service="$service"
  fi
done
firewall-cmd --reload

# The image's rpcbind (for NFS, unused here) listens on every address.
systemctl mask --now rpcbind.socket rpcbind.service
systemctl try-restart sshd # for 40-pq-kex.conf

# Security updates every night, and a restart once a week if one needs it.
dnf install -y dnf-automatic dnf-utils
systemctl daemon-reload
systemctl enable --now dnf-automatic.timer needs-restart.timer

bash /opt/cms/setup/setup.sh /opt/cms/setup
