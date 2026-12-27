# The function behind the Access page (#493): the only identity in the account that can
# change the pool's users and the grants. The site's role may call it, and it acts only on
# an owner's ID token (function/access_admin.py). Production and each nonprod account have
# one, so dev and stage test what production runs.
#
# Not part of modules/auth, which has no data sources so that a depends_on on it defers
# nothing; the zip below is one.

locals {
  # web/lib/access-admin.ts calls the function by this name.
  name = "${var.project_name}-access-admin"
}

data "archive_file" "function" {
  type        = "zip"
  source_file = "${path.module}/function/access_admin.py"
  output_path = "${path.module}/.build/access-admin.zip"
}

data "aws_iam_policy_document" "trust" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "this" {
  name               = local.name
  assume_role_policy = data.aws_iam_policy_document.trust.json
}

data "aws_iam_policy_document" "this" {
  statement {
    sid       = "CheckTheCaller"
    actions   = ["verifiedpermissions:IsAuthorizedWithToken"]
    resources = [var.policy_store_arn]
  }

  statement {
    sid = "ManageUsers"
    actions = [
      "cognito-idp:ListUsers",
      "cognito-idp:AdminListGroupsForUser",
      "cognito-idp:AdminAddUserToGroup",
      "cognito-idp:AdminRemoveUserFromGroup",
      "cognito-idp:AdminUserGlobalSignOut",
      "cognito-idp:AdminDeleteUser",
    ]
    resources = [var.user_pool_arn]
  }

  statement {
    sid       = "ManageGrants"
    actions   = ["dynamodb:Query", "dynamodb:PutItem", "dynamodb:DeleteItem"]
    resources = [var.grants_table_arn]
  }

  statement {
    sid       = "WriteOwnLogs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.this.arn}:*"]
  }
}

resource "aws_iam_role_policy" "this" {
  name   = local.name
  role   = aws_iam_role.this.id
  policy = data.aws_iam_policy_document.this.json
}

resource "aws_cloudwatch_log_group" "this" {
  name              = "/aws/lambda/${local.name}"
  retention_in_days = 30
}

resource "aws_lambda_function" "this" {
  function_name    = local.name
  role             = aws_iam_role.this.arn
  runtime          = "python3.12"
  architectures    = ["arm64"]
  handler          = "access_admin.handler"
  memory_size      = 256
  timeout          = 30
  filename         = data.archive_file.function.output_path
  source_code_hash = data.archive_file.function.output_base64sha256

  environment {
    variables = {
      USER_POOL_ID    = var.user_pool_id
      POLICY_STORE_ID = var.policy_store_id
      GRANTS_TABLE    = var.grants_table_name
    }
  }

  depends_on = [aws_cloudwatch_log_group.this, aws_iam_role_policy.this]
}
