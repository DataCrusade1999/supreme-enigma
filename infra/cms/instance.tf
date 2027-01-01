data "oci_core_images" "ol9" {
  compartment_id           = local.compartment_id
  operating_system         = "Oracle Linux"
  operating_system_version = "9"
  shape                    = "VM.Standard.A1.Flex"
  sort_by                  = "TIMECREATED"
  sort_order               = "DESC"
}

# With the VPN server, this uses up Oracle's free Arm machines (aws-org's oci/quotas.tf).
resource "oci_core_instance" "cms" {
  compartment_id      = local.compartment_id
  availability_domain = data.aws_ssm_parameter.terraform["oci_availability_domain"].insecure_value
  display_name        = "cms"
  shape               = "VM.Standard.A1.Flex"

  shape_config {
    ocpus         = 1
    memory_in_gbs = 6
  }

  source_details {
    source_type             = "image"
    source_id               = data.oci_core_images.ol9.images[0].id
    boot_volume_size_in_gbs = 50
  }

  create_vnic_details {
    subnet_id        = oci_core_subnet.cms.id
    assign_public_ip = true
    private_ip       = "10.0.1.10" # also in scripts/ops.sh
  }

  # The metadata service's old version answers any request, so a page that can be made to
  # fetch an address could read it.
  instance_options {
    are_legacy_imds_endpoints_disabled = true
  }

  metadata = {
    ssh_authorized_keys = data.aws_ssm_parameter.terraform["vpn_ssh_public_key"].insecure_value
    user_data           = local.user_data
  }

  lifecycle {
    prevent_destroy = true
    # Both count only at first boot; a newer image or an edited file must not replace a
    # running server. ops.sh cms install brings it changed files.
    ignore_changes = [metadata, source_details[0].source_id]

    precondition {
      condition     = length(local.user_data) <= 32000
      error_message = "user_data exceeds OCI's 32,000-byte metadata limit"
    }

    # First boot keeps it: an empty one would close the admin panel to everyone.
    precondition {
      condition     = can(cidrhost("${local.vpn_ip}/32", 0))
      error_message = "Oracle gave no private address for the VPN server"
    }
  }
}
