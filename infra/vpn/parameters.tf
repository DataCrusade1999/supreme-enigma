# Published by infra/prod/account/vpn.tf (#668). Read as insecure_value in locals.tf
# because none is a secret, and value would mark them sensitive in every plan.
data "aws_ssm_parameter" "account" {
  for_each = toset(["vpn_profile_arn", "vpn_role_arn", "vpn_trust_anchor_arn"])

  name = "/bgm-looper/account/${each.key}"
}

# Stored by hand (docs/runbooks/vpn.md), so CI and the owner's PC read the same values (#673).
# None is a secret, but this repo is public. Read as insecure_value, as above.
data "aws_ssm_parameter" "terraform" {
  for_each = toset(["oci_compartment_id", "oci_availability_domain", "vpn_ssh_public_key"])

  name = "/bgm-looper/terraform/${each.key}"
}

locals {
  compartment_id = data.aws_ssm_parameter.terraform["oci_compartment_id"].insecure_value
}
