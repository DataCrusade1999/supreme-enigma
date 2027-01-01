# A plan against mocked providers: no Oracle, AWS or Vercel credentials, as in infra/vpn.
# First boot happens once, so what it gets is checked here.

mock_provider "oci" {
  mock_data "oci_core_images" {
    defaults = { images = [{ id = "ocid1.image.oc1.us-sanjose-1.test" }] }
  }
  mock_data "oci_core_vcns" {
    defaults = { virtual_networks = [{ id = "ocid1.vcn.oc1.us-sanjose-1.test" }] }
  }
  mock_data "oci_core_route_tables" {
    defaults = { route_tables = [{ id = "ocid1.routetable.oc1.us-sanjose-1.test" }] }
  }
  # Oracle's lists leave the addresses empty; only the lookups of one thing have them.
  mock_data "oci_bastion_bastions" {
    defaults = { bastions = [{ id = "ocid1.bastion.oc1.us-sanjose-1.test", private_endpoint_ip_address = "" }] }
  }
  mock_data "oci_bastion_bastion" {
    defaults = { private_endpoint_ip_address = "10.0.0.99" }
  }
  mock_data "oci_core_instances" {
    defaults = { instances = [
      { id = "ocid1.instance.oc1.us-sanjose-1.old", private_ip = "", state = "TERMINATED" },
      { id = "ocid1.instance.oc1.us-sanjose-1.test", private_ip = "", state = "STOPPED" },
    ] }
  }
  mock_data "oci_core_vnic_attachments" {
    defaults = { vnic_attachments = [{ vnic_id = "ocid1.vnic.oc1.us-sanjose-1.test" }] }
  }
  mock_data "oci_core_vnic" {
    defaults = { private_ip_address = "10.0.0.50" }
  }
}

mock_provider "vercel" {}

# Values as long as the real ones, because user_data has a size limit.
mock_provider "aws" {
  override_data {
    target = data.aws_ssm_parameter.account["cms_profile_arn"]
    values = { insecure_value = "arn:aws:rolesanywhere:us-east-1:000000000000:profile/00000000-0000-0000-0000-000000000000" }
  }
  override_data {
    target = data.aws_ssm_parameter.account["cms_trust_anchor_arn"]
    values = { insecure_value = "arn:aws:rolesanywhere:us-east-1:000000000000:trust-anchor/00000000-0000-0000-0000-000000000000" }
  }
  override_data {
    target = data.aws_ssm_parameter.account["cms_role_arn"]
    values = { insecure_value = "arn:aws:iam::000000000000:role/bgm-looper-cms-instance" }
  }
}

variables {
  vercel_api_token = "test"
}

run "first_boot" {
  command = plan

  # The 32,000-byte limit itself is the instance's precondition. This keeps room to grow.
  assert {
    condition     = length(local.user_data) < 24000
    error_message = "user_data is ${length(local.user_data)} bytes of Oracle's 32,000"
  }

  assert {
    condition = toset([for f in local.cloud_config.write_files : trimprefix(f.path, "/opt/cms/setup/") if startswith(f.path, "/opt/cms/setup/")]) == setunion(
      ["requirements.txt"],
      [for f in fileset("${path.module}/server", "**") : f if !startswith(f, "test/") && !startswith(basename(f), "check-")]
    )
    error_message = "first boot has to carry every server file, and no test"
  }

  assert {
    condition = toset([for f in local.cloud_config.write_files : f.path if !startswith(f.path, "/opt/cms/setup/")]) == toset([
      "/etc/cms/caddy.env", "/etc/cms/cms-dev.env", "/etc/cms/cms-stage.env", "/etc/cms/cms-prod.env",
      "/etc/dnf/automatic.conf", "/etc/ssh/sshd_config.d/40-pq-kex.conf",
      "/etc/systemd/system/needs-restart.service", "/etc/systemd/system/needs-restart.timer",
      "/usr/local/sbin/cms-bootstrap.sh",
    ])
    error_message = "first boot's other files are not the expected ones"
  }

  assert {
    condition     = alltrue([for f in local.cloud_config.write_files : !strcontains(f.content, "\r")])
    error_message = "a file has Windows line endings"
  }

  assert {
    condition     = local.cloud_config.runcmd == [["/usr/local/sbin/cms-bootstrap.sh"]]
    error_message = "first boot has to run the bootstrap"
  }
}

run "settings" {
  command = plan

  assert {
    condition     = local.env_files["caddy.env"] == "VPN_PRIVATE_IP=10.0.0.50\n"
    error_message = "Caddy has to know the VPN server's private address"
  }

  assert {
    condition     = strcontains(local.env_files["cms-dev.env"], "\nBRANCH=dev\nSIGNERS=\"dev\"\n") && strcontains(local.env_files["cms-stage.env"], "\nBRANCH=stage\nSIGNERS=\"stage\"\n") && strcontains(local.env_files["cms-prod.env"], "\nBRANCH=main\nSIGNERS=\"stage main\"\n")
    error_message = "each instance follows its own branch, and production needs both signatures"
  }

  assert {
    condition     = [for name in ["dev", "stage", "prod"] : name if strcontains(local.env_files["cms-${name}.env"], "BACKUP_BUCKET=")] == ["prod"]
    error_message = "only production is backed up"
  }

  # Each one's AWS values are its own account's.
  assert {
    condition = alltrue([for name, account in { dev = "624586968135", stage = "792682047320", prod = "000000000000" } :
      length(regexall(":${account}:(profile|trust-anchor|role)/", local.env_files["cms-${name}.env"])) == 3
    ])
    error_message = "an instance has another account's ARNs"
  }
}

run "network" {
  command = plan

  assert {
    condition = toset([for r in oci_core_security_list.cms.ingress_security_rules :
      "${r.protocol} ${r.source} ${join(",", concat([for o in r.tcp_options : "${o.min}-${o.max}"], [for o in r.icmp_options : "${o.type}/${o.code}"]))}"
    ]) == toset(["6 0.0.0.0/0 443-443", "6 10.0.0.99/32 22-22", "1 0.0.0.0/0 3/4"])
    error_message = "only 443 is public, and SSH comes only from the Bastion"
  }

  # Everything but 10.0.0.0/8, which holds the VPN server.
  assert {
    condition = toset([for r in oci_core_security_list.cms.egress_security_rules : r.destination]) == toset([
      "0.0.0.0/5", "8.0.0.0/7", "11.0.0.0/8", "12.0.0.0/6", "16.0.0.0/4", "32.0.0.0/3", "64.0.0.0/2", "128.0.0.0/1",
    ])
    error_message = "the server must not be able to open connections to the VPN's subnet"
  }

  assert {
    condition     = oci_core_instance.cms.shape == "VM.Standard.A1.Flex" && oci_core_instance.cms.shape_config[0].ocpus == 1 && oci_core_instance.cms.shape_config[0].memory_in_gbs == 6 && tonumber(oci_core_instance.cms.source_details[0].boot_volume_size_in_gbs) == 50
    error_message = "only this size is free"
  }

  assert {
    condition     = oci_core_instance.cms.create_vnic_details[0].private_ip == "10.0.1.10"
    error_message = "ops.sh and the VPN server's firewall use this address"
  }

  assert {
    condition     = toset(keys(vercel_dns_record.cms)) == toset(["cms", "cms.dev", "cms.stage"])
    error_message = "each instance needs its name"
  }
}

# The server ignores later changes to its first-boot data, so an empty address has to stop
# the plan.
run "no_bastion_address" {
  command = plan

  override_data {
    target = data.oci_bastion_bastion.vpn
    values = { private_endpoint_ip_address = "" }
  }

  expect_failures = [oci_core_security_list.cms]
}

run "no_vpn_address" {
  command = plan

  override_data {
    target = data.oci_core_vnic.vpn
    values = { private_ip_address = "" }
  }

  expect_failures = [oci_core_instance.cms]
}

# Without an instance to ask for, Oracle lists every network card, this server's too.
run "no_vpn_server" {
  command = plan

  override_data {
    target = data.oci_core_instances.vpn
    values = { instances = [{ id = "ocid1.instance.oc1.us-sanjose-1.old", state = "TERMINATED" }] }
  }

  expect_failures = [data.oci_core_vnic_attachments.vpn]
}
