data "oci_core_images" "ol9" {
  compartment_id           = local.compartment_id
  operating_system         = "Oracle Linux"
  operating_system_version = "9"
  shape                    = "VM.Standard.A1.Flex"
  sort_by                  = "TIMECREATED"
  sort_order               = "DESC"
}

resource "oci_core_instance" "vpn" {
  compartment_id      = local.compartment_id
  availability_domain = data.aws_ssm_parameter.terraform["oci_availability_domain"].insecure_value
  display_name        = "vpn"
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
    subnet_id        = oci_core_subnet.vpn.id
    assign_public_ip = true
  }

  metadata = {
    ssh_authorized_keys = data.aws_ssm_parameter.terraform["vpn_ssh_public_key"].insecure_value
    # Compressed once as a whole: Oracle counts the base64. cloud-init unpacks it.
    user_data = base64gzip(local.user_data)
  }

  lifecycle {
    prevent_destroy = true
    # user_data and the image are fixed at first boot; a newer image or an edited
    # template must not replace a running VM.
    ignore_changes = [metadata, source_details[0].source_id]

    precondition {
      condition     = length(base64gzip(local.user_data)) <= 32000
      error_message = "user_data exceeds OCI's 32,000-byte metadata limit"
    }
  }
}
