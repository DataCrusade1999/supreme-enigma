# Published by infra/prod/account/vpn.tf (#668). Read as insecure_value in locals.tf
# because none is a secret, and value would mark them sensitive in every plan.
data "aws_ssm_parameter" "account" {
  for_each = toset(["vpn_profile_arn", "vpn_role_arn", "vpn_trust_anchor_arn"])

  name = "/bgm-looper/account/${each.key}"
}
