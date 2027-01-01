# Published by infra/prod/account (#803). Production's only: dev's and stage's are in
# accounts this stack's role can't read, so locals.tf has those.
data "aws_ssm_parameter" "account" {
  for_each = toset(["cms_profile_arn", "cms_role_arn", "cms_trust_anchor_arn"])

  name = "/bgm-looper/account/${each.key}"
}

# The ones infra/vpn uses, stored by hand (docs/runbooks/vpn.md). None is a secret, so both
# are read as insecure_value: value would mark them sensitive in every plan.
data "aws_ssm_parameter" "terraform" {
  for_each = toset(["oci_compartment_id", "oci_availability_domain", "vpn_ssh_public_key"])

  name = "/bgm-looper/terraform/${each.key}"
}
