# The stage environment in the stage account (792682047320): its bucket, Lambda, alarm,
# resume grant and preview Vercel vars. Apply infra/stage/account first; this
# stack reads the parameters it publishes and finds its Vercel role, ECR repo and alerts
# topic by name.

# Published by infra/modules/nonprod-account/parameters.tf (#668). Read as insecure_value
# below because none is a secret, and value would mark them sensitive in every plan.
data "aws_ssm_parameter" "account" {
  for_each = toset([
    "avp_policy_store_id", "cognito_client_id", "cognito_domain_url",
    "cognito_user_pool_id", "vercel_role_arn",
  ])

  name = "/bgm-looper/account/${each.key}"
}

module "env" {
  source = "../../modules/nonprod-app"

  env               = "stage"
  project_name      = "bgm-looper"
  vercel_git_branch = "stage"

  vercel_role_arn      = data.aws_ssm_parameter.account["vercel_role_arn"].insecure_value
  cognito_user_pool_id = data.aws_ssm_parameter.account["cognito_user_pool_id"].insecure_value
  cognito_client_id    = data.aws_ssm_parameter.account["cognito_client_id"].insecure_value
  cognito_domain_url   = data.aws_ssm_parameter.account["cognito_domain_url"].insecure_value
  avp_policy_store_id  = data.aws_ssm_parameter.account["avp_policy_store_id"].insecure_value
  openrouter_api_key   = data.aws_ssm_parameter.terraform["openrouter_api_key"].value

  # Only read when the function is first created; see the module's variable comment.
  # A placeholder: Task 12 of the nonprod-accounts plan replaces it with a tag stage's
  # CI has actually pushed to this account's ECR, before the first apply.
  bootstrap_image_tag = "stage-37f1cf03846f10993c2fc7516e47e1d8e8b1664b"
}

# Lambda created this log group before Terraform managed it (#450). Once applied the
# block is a no-op and can be deleted.
import {
  to = module.env.module.environment.aws_cloudwatch_log_group.lambda
  id = "/aws/lambda/bgm-looper-processor-stage"
}
