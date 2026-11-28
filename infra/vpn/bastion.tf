resource "oci_bastion_bastion" "vpn" {
  compartment_id               = var.compartment_id
  bastion_type                 = "STANDARD"
  name                         = "vpn"
  target_subnet_id             = oci_core_subnet.vpn.id
  client_cidr_block_allow_list = [var.bastion_client_cidr]
  max_session_ttl_in_seconds   = 10800
}
