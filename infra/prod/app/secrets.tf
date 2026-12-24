# This account's copies of the secrets, stored by hand (docs/runbooks/infra-apply-teardown.md).
# Only the Terraform roles and the administrator role can decrypt them: the
# protect-parameter-secrets SCP in the aws-org repo.
# Ephemeral, so the token stays out of the state and the plan file: only the provider uses it.
ephemeral "aws_ssm_parameter" "vercel_api_token" {
  arn = "arn:aws:ssm:us-east-1:223376380711:parameter/bgm-looper/terraform/vercel_api_token"
}
