# What this environment's app stack needs from this one, so that it can read these
# values instead of this stack's whole state, which holds secrets (#668).
resource "aws_ssm_parameter" "app" {
  for_each = {
    cognito_user_pool_id = module.auth.user_pool_id
    cognito_client_id    = module.auth.client_id
    cognito_domain_url   = module.auth.domain_url
    avp_policy_store_id  = module.auth.policy_store_id
    vercel_role_arn      = aws_iam_role.vercel_preview.arn
  }

  name  = "/${var.project_name}/account/${each.key}"
  type  = "String"
  value = each.value
}
