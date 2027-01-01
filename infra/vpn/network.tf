resource "oci_core_vcn" "vpn" {
  compartment_id = local.compartment_id
  display_name   = "vpn"
  cidr_blocks    = ["10.0.0.0/16"]
}

resource "oci_core_internet_gateway" "vpn" {
  compartment_id = local.compartment_id
  vcn_id         = oci_core_vcn.vpn.id
  display_name   = "vpn"
}

resource "oci_core_route_table" "vpn" {
  compartment_id = local.compartment_id
  vcn_id         = oci_core_vcn.vpn.id
  display_name   = "vpn"

  route_rules {
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
    network_entity_id = oci_core_internet_gateway.vpn.id
  }
}

resource "oci_core_security_list" "vpn" {
  compartment_id = local.compartment_id
  vcn_id         = oci_core_vcn.vpn.id
  display_name   = "vpn"

  # WireGuard
  ingress_security_rules {
    protocol = "17"
    source   = "0.0.0.0/0"

    udp_options {
      min = 51820
      max = 51820
    }
  }

  # DNS over TLS for Private DNS. dnsdist answers only a query whose SNI is the
  # secret hostname under dns.ashutosh-pandey.com and drops everything else.
  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"

    tcp_options {
      min = 853
      max = 853
    }
  }

  # SSH from inside the subnet only, which is where the Bastion's sessions come from
  ingress_security_rules {
    protocol = "6"
    source   = "10.0.0.0/24"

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

  egress_security_rules {
    protocol    = "all"
    destination = "0.0.0.0/0"
  }
}

# The VCN's default security list comes with SSH open to 0.0.0.0/0. No subnet
# uses it, but anything attached to it later would inherit that, so it has no rules.
resource "oci_core_default_security_list" "vpn" {
  manage_default_resource_id = oci_core_vcn.vpn.default_security_list_id
  display_name               = "Default Security List for vpn (no rules)"
}

resource "oci_core_subnet" "vpn" {
  compartment_id    = local.compartment_id
  vcn_id            = oci_core_vcn.vpn.id
  display_name      = "vpn"
  cidr_block        = "10.0.0.0/24"
  route_table_id    = oci_core_route_table.vpn.id
  security_list_ids = [oci_core_security_list.vpn.id]
}
