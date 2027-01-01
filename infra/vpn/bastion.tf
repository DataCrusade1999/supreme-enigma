resource "oci_bastion_bastion" "vpn" {
  compartment_id               = local.compartment_id
  bastion_type                 = "STANDARD"
  name                         = "vpn"
  target_subnet_id             = oci_core_subnet.vpn.id
  client_cidr_block_allow_list = ["192.0.2.1/32"] # nobody's address (RFC 5737)
  max_session_ttl_in_seconds   = 10800

  lifecycle {
    # The owner's public IP changes; scripts/ops.sh sets the allowlist to the
    # current IP before each Bastion session, so Terraform only seeds it. The
    # owner's IP is never written here: this repo is public.
    ignore_changes = [client_cidr_block_allow_list]
  }
}
