# Fine-grained access to /tools (spec 2026-09-29-access-control-design.md).
# Verified Permissions decides every gated request from the Cedar files under
# infra/modules/auth/cedar/, with the Cognito user pool as its identity source.
# The store is in module.auth (auth.tf); this file grants production's Vercel role
# use of it, of the grants table and of the function behind the Access page. Dev and stage have their own, in their own accounts.

# Access emails (#300) go out from this address. Zoho receives replies: access@ is
# an alias of the owner's mailbox (#403).
locals {
  access_address = "access@${vercel_project_domain.custom.domain}"
}

# What the Access page calls to change users and grants (#493).
module "access_admin" {
  source = "../../modules/access-admin"

  project_name      = var.project_name
  user_pool_id      = module.auth.user_pool_id
  user_pool_arn     = module.auth.user_pool_arn
  policy_store_id   = module.auth.policy_store_id
  policy_store_arn  = module.auth.policy_store_arn
  grants_table_name = module.auth.access_grants_table_name
  grants_table_arn  = module.auth.access_grants_table_arn
}

resource "aws_iam_role_policy" "vercel_access" {
  name = "${var.project_name}-vercel-access"
  role = aws_iam_role.vercel.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "AuthorizeRequests"
        Effect   = "Allow"
        Action   = ["verifiedpermissions:IsAuthorizedWithToken"]
        Resource = [module.auth.policy_store_arn]
      },
      {
        Sid      = "ReadGrants"
        Effect   = "Allow"
        Action   = ["dynamodb:GetItem", "dynamodb:Query"]
        Resource = [module.auth.access_grants_table_arn]
      },
      {
        # Counts a use. It can't raise a limit or extend a grant: DynamoDB lists every
        # attribute a request names, its condition included (web/lib/authz/grants.ts).
        # It could reset a count, which gains hacked code nothing: this role can already
        # call what the counts protect.
        Sid      = "CountUses"
        Effect   = "Allow"
        Action   = ["dynamodb:UpdateItem"]
        Resource = [module.auth.access_grants_table_arn]
        Condition = {
          "ForAllValues:StringEquals" = { "dynamodb:Attributes" = ["sub", "action", "used"] }
          Null                        = { "dynamodb:Attributes" = "false" }
        }
      },
      {
        # Users and grants change only through this function, on an owner's token (#493).
        Sid      = "ManageAccess"
        Effect   = "Allow"
        Action   = ["lambda:InvokeFunction"]
        Resource = [module.access_admin.function_arn]
      },
      {
        Sid      = "SendAccessEmail"
        Effect   = "Allow"
        Action   = ["ses:SendEmail"]
        Resource = [aws_sesv2_email_identity.domain.arn]
        Condition = {
          StringEquals = { "ses:FromAddress" = local.access_address }
        }
      },
    ]
  })
}

resource "vercel_project_environment_variable" "avp_policy_store_id" {
  project_id = vercel_project.looper.id
  key        = "AVP_POLICY_STORE_ID"
  value      = module.auth.policy_store_id
  target     = ["production"]
  sensitive  = false
}

resource "vercel_project_environment_variable" "access_grants_table" {
  project_id = vercel_project.looper.id
  key        = "ACCESS_GRANTS_TABLE"
  value      = module.auth.access_grants_table_name
  target     = ["production"]
  sensitive  = false
}

resource "vercel_project_environment_variable" "access_from_email" {
  project_id = vercel_project.looper.id
  key        = "ACCESS_FROM_EMAIL"
  value      = local.access_address
  target     = ["production"]
  sensitive  = false
}
