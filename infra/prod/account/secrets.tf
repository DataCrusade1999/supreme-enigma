# This account's copies of the secrets, stored by hand (docs/runbooks/infra-apply-teardown.md).
# Only the Terraform roles and the administrator role can decrypt them: the
# protect-parameter-secrets SCP in the aws-org repo.
data "aws_ssm_parameter" "terraform" {
  for_each = toset(["alert_email", "google_client_secret", "openrouter_api_key"])

  name = "/bgm-looper/terraform/${each.key}"
}

# Ephemeral, so the token stays out of the state and the plan file: only the provider uses it.
ephemeral "aws_ssm_parameter" "vercel_api_token" {
  arn = "arn:aws:ssm:us-east-1:223376380711:parameter/bgm-looper/terraform/vercel_api_token"
}
