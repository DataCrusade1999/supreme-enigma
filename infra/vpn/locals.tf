locals {
  # IAM Roles Anywhere credential helper 1.8.6, Linux aarch64 build
  # (needs glibc 2.34, which Oracle Linux 9 has).
  signing_helper = {
    url    = "https://rolesanywhere.amazonaws.com/releases/1.8.6/Aarch64/Linux/Amzn2023/aws_signing_helper"
    sha256 = "b8a1800a9f483674a376170e1eabc0796a4ad3b7ac048670de9346975e9925dc"
  }
}

locals {
  agent_dir = "${path.module}/agent"

  # LF line endings, so an apply from Windows ships the same bytes as one from Linux.
  # dns_stats.py is left out from when user_data had no room for it; deploy-agent
  # copies it to a rebuilt VM.
  agent_files = {
    for f in setsubtract(
      setunion(fileset(local.agent_dir, "vpn_agent/*.py"), fileset(local.agent_dir, "requirements.txt")),
      ["vpn_agent/dns_stats.py"]
    ) :
    f => replace(file("${local.agent_dir}/${f}"), "\r\n", "\n")
  }

  # setup.sh installs these on first boot. test.sh is not embedded.
  pihole_files = {
    for f in ["pihole-ctl.sh", "setup.sh", "pihole.container", "dns-fallback.service"] :
    f => replace(file("${path.module}/pihole/${f}"), "\r\n", "\n")
  }

  user_data = templatefile("${path.module}/cloud-init.yaml.tftpl", {
    agent_files           = local.agent_files
    pihole_files          = local.pihole_files
    trust_anchor_arn      = data.aws_ssm_parameter.account["vpn_trust_anchor_arn"].insecure_value
    profile_arn           = data.aws_ssm_parameter.account["vpn_profile_arn"].insecure_value
    role_arn              = data.aws_ssm_parameter.account["vpn_role_arn"].insecure_value
    signing_helper_url    = local.signing_helper.url
    signing_helper_sha256 = local.signing_helper.sha256
  })
}
