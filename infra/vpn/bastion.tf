resource "oci_bastion_bastion" "vpn" {
  compartment_id               = var.compartment_id
  bastion_type                 = "STANDARD"
  name                         = "vpn"
  target_subnet_id             = oci_core_subnet.vpn.id
  client_cidr_block_allow_list = [var.bastion_client_cidr]
  max_session_ttl_in_seconds   = 10800

  lifecycle {
    # The owner's public IP changes; scripts/ops.sh sets the allowlist to the
    # current IP before each Bastion session, so Terraform only seeds it.
    ignore_changes = [client_cidr_block_allow_list]
  }
}
