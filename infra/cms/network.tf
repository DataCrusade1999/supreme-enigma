# The server lives in the VPN's network (infra/vpn), in a subnet of its own. Found by name,
# because no stack reads another's state.
data "oci_core_vcns" "vpn" {
  compartment_id = local.compartment_id
  display_name   = "vpn"
  state          = "AVAILABLE"
}

data "oci_core_route_tables" "vpn" {
  compartment_id = local.compartment_id
  vcn_id         = local.vcn_id
  display_name   = "vpn"
  state          = "AVAILABLE"
}

data "oci_bastion_bastions" "vpn" {
  compartment_id          = local.compartment_id
  name                    = "vpn"
  bastion_lifecycle_state = "ACTIVE"
}

data "oci_core_instances" "vpn" {
  compartment_id = local.compartment_id
  display_name   = "vpn"
  state          = "RUNNING"
}

locals {
  compartment_id = data.aws_ssm_parameter.terraform["oci_compartment_id"].insecure_value
  vcn_id         = one(data.oci_core_vcns.vpn.virtual_networks[*].id)
  bastion_ip     = one(data.oci_bastion_bastions.vpn.bastions[*].private_endpoint_ip_address)
  vpn_ip         = one(data.oci_core_instances.vpn.instances[*].private_ip)
}

resource "oci_core_security_list" "cms" {
  compartment_id = local.compartment_id
  vcn_id         = local.vcn_id
  display_name   = "cms"

  # HTTPS: the API for everyone, and the admin panel for the VPN server (Caddy tells them apart)
  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"

    tcp_options {
      min = 443
      max = 443
    }
  }

  # SSH, from the Bastion and nothing else in the network
  ingress_security_rules {
    protocol = "6"
    source   = "${local.bastion_ip}/32"

    tcp_options {
      min = 22
      max = 22
    }
  }

  # Path MTU discovery
  ingress_security_rules {
    protocol = "1"
    source   = "0.0.0.0/0"

    icmp_options {
      type = 3
      code = 4
    }
  }

  # Everywhere but 10.0.0.0/8, so this server can't open a connection to the VPN server.
  # Oracle's rules can only allow, so this is what is left of the address space without it.
  dynamic "egress_security_rules" {
    for_each = ["0.0.0.0/5", "8.0.0.0/7", "11.0.0.0/8", "12.0.0.0/6", "16.0.0.0/4", "32.0.0.0/3", "64.0.0.0/2", "128.0.0.0/1"]
    content {
      protocol    = "all"
      destination = egress_security_rules.value
    }
  }
}

resource "oci_core_subnet" "cms" {
  compartment_id    = local.compartment_id
  vcn_id            = local.vcn_id
  display_name      = "cms"
  cidr_block        = "10.0.1.0/24"
  route_table_id    = one(data.oci_core_route_tables.vpn.route_tables[*].id)
  security_list_ids = [oci_core_security_list.cms.id]
}
