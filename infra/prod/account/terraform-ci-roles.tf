# Terraform in CI (#339): a read-only plan role and an apply role, assumed by
# .github/workflows/terraform.yml through the GitHub OIDC provider in oidc-roles.tf. Dev's
# and stage's stacks use their own accounts' roles (infra/modules/nonprod-account). Every
# trust policy uses StringEquals on explicit subjects, never a wildcard — see the
# ci_deploy role's comment for why. The workstation's `personal` credentials stay the
# break-glass path if CI ever locks itself out.

locals {
  tf_state_bucket_arn = "arn:aws:s3:::bgm-looper-tf-state-${data.aws_caller_identity.current.account_id}"
  account_id          = data.aws_caller_identity.current.account_id

  # Bucket configuration only, never objects: Terraform manages no object, and `s3:*`
  # trips Trivy's AWS-0345 in deploy.yml's test job. Removing CORS, lifecycle or the public access
  # block is a Put of the same name, so these cover deletes too.
  tf_bucket_actions = [
    "s3:CreateBucket", "s3:PutBucket*", "s3:DeleteBucket*",
    "s3:PutLifecycleConfiguration", "s3:PutEncryptionConfiguration",
  ]

  # The account's CloudTrail trail and its log bucket (#375), in old-cloudtrail-bucket.tf.
  audit_trail_name  = "${var.project_name}-audit"
  audit_bucket_name = "${var.project_name}-cloudtrail-${data.aws_caller_identity.current.account_id}"
}

data "aws_iam_policy_document" "tf_trust" {
  for_each = {
    plan = ["${local.github_sub_prefix}:pull_request", "${local.github_sub_prefix}:ref:refs/heads/dev"]
    # main applies both production stacks, `prod/account` then `prod/app` (#524), from
    # terraform.yml's apply-prod job. A job in an environment gets the environment's
    # subject instead of the branch's, and terraform-prod needs the owner's approval
    # and allows only main, so nothing applies to production unattended (#399).
    prod = ["${local.github_sub_prefix}:environment:terraform-prod"]
  }

  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = each.value
    }
  }
}

# PR plans and the weekly drift plan. Plans run with -lock=false, so read-only is
# enough. ReadOnlyAccess includes the state files, which hold secrets in plain text, so
# anyone who can push a branch can read them through a PR's plan. Accepted (#400). Fork PRs
# get no OIDC token while the repo's "send secrets to fork PRs" setting stays off.
resource "aws_iam_role" "tf_plan" {
  name               = "${var.project_name}-tf-plan"
  assume_role_policy = data.aws_iam_policy_document.tf_trust["plan"].json
}

resource "aws_iam_role_policy_attachment" "tf_plan_readonly" {
  role       = aws_iam_role.tf_plan.name
  policy_arn = "arn:aws:iam::aws:policy/ReadOnlyAccess"
}

# ReadOnlyAccess has no verifiedpermissions:ListTagsForResource, which the provider
# calls on every refresh of the policy store (#359).
data "aws_iam_policy_document" "tf_plan" {
  statement {
    sid       = "VerifiedPermissionsReads"
    actions   = ["verifiedpermissions:Get*", "verifiedpermissions:List*"]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "tf_plan" {
  name   = "${var.project_name}-tf-plan"
  role   = aws_iam_role.tf_plan.id
  policy = data.aws_iam_policy_document.tf_plan.json
}

# `prod/account` then `prod/app` on pushes to main, plus manual runs of either from main
# (#524), each approved by the owner in the terraform-prod environment (#399). Only that
# environment is trusted, so a `prod/account` change reaches production when it ships,
# not when it merges to dev. Every service the stacks manage, with IAM limited to this
# project's names. It can edit its own role, which is why the approval matters; a local
# apply is the way back.
resource "aws_iam_role" "tf_apply_prod" {
  name               = "${var.project_name}-tf-apply-prod"
  assume_role_policy = data.aws_iam_policy_document.tf_trust["prod"].json
}

resource "aws_iam_role_policy_attachment" "tf_apply_prod_readonly" {
  role       = aws_iam_role.tf_apply_prod.name
  policy_arn = "arn:aws:iam::aws:policy/ReadOnlyAccess"
}

data "aws_iam_policy_document" "tf_apply_prod" {
  statement {
    sid     = "State"
    actions = ["s3:PutObject", "s3:DeleteObject"]
    resources = [
      "${local.tf_state_bucket_arn}/shared/*",
      "${local.tf_state_bucket_arn}/envs/main/*",
      "${local.tf_state_bucket_arn}/vpn/*", # infra/vpn, on Oracle (#673)
      "${local.tf_state_bucket_arn}/cms/*", # infra/cms, on Oracle (#873)
    ]
  }
  # The services the stacks manage, each limited to this project's resources (#401):
  # by name where the stacks name them, and to this account where AWS picks the ID
  # (user pool, certificate, policy store, SES identities).
  statement {
    sid = "ProjectNamedResources"
    actions = [
      "lambda:*", "logs:*", "sns:*", "ecr:*", "cloudwatch:*", "budgets:*", "dynamodb:*",
    ]
    resources = [
      "arn:aws:lambda:${var.aws_region}:${local.account_id}:function:${var.project_name}-*",
      "arn:aws:logs:${var.aws_region}:${local.account_id}:log-group:/aws/lambda/${var.project_name}-*",
      "arn:aws:sns:${var.aws_region}:${local.account_id}:${var.project_name}-*",
      "arn:aws:ecr:${var.aws_region}:${local.account_id}:repository/${var.project_name}-*",
      "arn:aws:cloudwatch:${var.aws_region}:${local.account_id}:alarm:${var.project_name}-*",
      "arn:aws:budgets::${local.account_id}:budget/${var.project_name}-*",
      "arn:aws:dynamodb:${var.aws_region}:${local.account_id}:table/site-access-grants",
      "arn:aws:dynamodb:${var.aws_region}:${local.account_id}:table/${var.project_name}-vpn",
    ]
  }
  statement {
    # The VPN VM's IAM Roles Anywhere trust anchor and profile, in vpn.tf (#594).
    sid     = "RolesAnywhere"
    actions = ["rolesanywhere:*"]
    resources = [
      "arn:aws:rolesanywhere:${var.aws_region}:${local.account_id}:trust-anchor/*",
      "arn:aws:rolesanywhere:${var.aws_region}:${local.account_id}:profile/*",
    ]
  }
  statement {
    # Creating and tagging them takes no resource ARN until the call returns (#594).
    sid       = "RolesAnywhereCreates"
    actions   = ["rolesanywhere:CreateTrustAnchor", "rolesanywhere:CreateProfile", "rolesanywhere:TagResource"]
    resources = ["*"]
  }
  statement {
    # The first trust anchor creates Roles Anywhere's service-linked role (#594).
    sid       = "RolesAnywhereServiceLinkedRole"
    actions   = ["iam:CreateServiceLinkedRole"]
    resources = ["arn:aws:iam::${local.account_id}:role/aws-service-role/rolesanywhere.amazonaws.com/*"]
    condition {
      test     = "StringEquals"
      variable = "iam:AWSServiceName"
      values   = ["rolesanywhere.amazonaws.com"]
    }
  }
  statement {
    sid     = "ProjectAccountResources"
    actions = ["cognito-idp:*", "acm:*", "ses:*", "verifiedpermissions:*"]
    resources = [
      "arn:aws:cognito-idp:${var.aws_region}:${local.account_id}:userpool/*",
      "arn:aws:acm:${var.aws_region}:${local.account_id}:certificate/*",
      "arn:aws:ses:${var.aws_region}:${local.account_id}:identity/*",
      "arn:aws:ses:${var.aws_region}:${local.account_id}:configuration-set/*",
      "arn:aws:verifiedpermissions::${local.account_id}:policy-store/*",
    ]
  }
  statement {
    # Creates that take no resource ARN, and SES's account-level settings.
    sid = "ArnlessCreates"
    actions = [
      "cognito-idp:CreateUserPool", "acm:RequestCertificate",
      "verifiedpermissions:CreatePolicyStore",
      "ses:PutAccountSuppressionAttributes", "ses:PutAccountDetails",
    ]
    resources = ["*"]
  }
  statement {
    sid     = "Bucket"
    actions = local.tf_bucket_actions
    resources = [
      "arn:aws:s3:::${local.data_bucket_names["main"]}",
      "arn:aws:s3:::${local.audit_bucket_name}",
      "arn:aws:s3:::${local.cms_media_bucket_name}",
    ]
  }
  statement {
    # The CMS's pictures (#803): CloudFront and the web ACL its Free plan requires.
    # AWS picks the distribution's ID, so these are limited to the account.
    sid     = "CmsMediaDelivery"
    actions = ["cloudfront:*", "wafv2:*"]
    resources = [
      "arn:aws:cloudfront::${local.account_id}:*",
      "arn:aws:wafv2:${var.aws_region}:${local.account_id}:global/*",
    ]
  }
  statement {
    # AWS checks these creates against no resource ARN at all, so an account-scoped grant
    # refuses them.
    sid = "CmsMediaDeliveryCreates"
    actions = [
      "cloudfront:CreateDistribution", "cloudfront:CreateConnectionGroup",
      "cloudfront:CreateOriginAccessControl",
    ]
    resources = ["*"]
  }
  statement {
    # These take no resource ARN. ApprovePaidSubscription and UpdateSubscription, which can
    # start billing, are left out here and denied by the organization (aws-org).
    sid = "CmsMediaFreePlan"
    actions = [
      "pricingplanmanager:CreateSubscription", "pricingplanmanager:CancelSubscription",
      "pricingplanmanager:AssociateResourcesToSubscription",
      "pricingplanmanager:DisassociateResourcesFromSubscription",
    ]
    resources = ["*"]
  }
  statement {
    sid       = "AuditTrail"
    actions   = ["cloudtrail:*"]
    resources = ["arn:aws:cloudtrail:${var.aws_region}:${local.account_id}:trail/${local.audit_trail_name}"]
  }
  statement {
    # CreateDetector takes no resource ARN; the detector's ID only exists afterwards (#376).
    # Reads come from ReadOnlyAccess. Every other ARN-less GuardDuty action (members,
    # organization admin, IP and threat-intel sets) stays out.
    sid       = "GuardDutyCreate"
    actions   = ["guardduty:CreateDetector"]
    resources = ["*"]
  }
  statement {
    sid       = "GuardDutyDetector"
    actions   = ["guardduty:*"]
    resources = ["arn:aws:guardduty:${var.aws_region}:${local.account_id}:detector/*"]
  }
  statement {
    # Creating the first detector creates GuardDuty's service-linked role.
    sid       = "GuardDutyServiceLinkedRole"
    actions   = ["iam:CreateServiceLinkedRole"]
    resources = ["arn:aws:iam::${local.account_id}:role/aws-service-role/guardduty.amazonaws.com/*"]
    condition {
      test     = "StringEquals"
      variable = "iam:AWSServiceName"
      values   = ["guardduty.amazonaws.com"]
    }
  }
  statement {
    # Alert rules that publish to the alerts topic (#376, #378).
    sid       = "EventRules"
    actions   = ["events:*"]
    resources = ["arn:aws:events:${var.aws_region}:${local.account_id}:rule/${var.project_name}-*"]
  }
  statement {
    # For the values this stack publishes for infra/vpn, in vpn.tf (#668).
    sid       = "Parameters"
    actions   = ["ssm:*"]
    resources = ["arn:aws:ssm:${var.aws_region}:${local.account_id}:parameter/${var.project_name}/*"]
  }
  statement {
    sid     = "ProjectIam"
    actions = ["iam:*"]
    resources = [
      "arn:aws:iam::${local.account_id}:role/${var.project_name}-*",
      "arn:aws:iam::${local.account_id}:policy/${var.project_name}-*",
      aws_iam_openid_connect_provider.github.arn,
      aws_iam_openid_connect_provider.vercel.arn,
    ]
  }
  statement {
    sid       = "NoStateBucketChanges"
    effect    = "Deny"
    actions   = ["s3:DeleteBucket", "s3:PutBucketPolicy", "s3:DeleteBucketPolicy", "s3:PutBucketVersioning", "s3:PutLifecycleConfiguration"]
    resources = [local.tf_state_bucket_arn]
  }
}

resource "aws_iam_role_policy" "tf_apply_prod" {
  name   = "${var.project_name}-tf-apply-prod"
  role   = aws_iam_role.tf_apply_prod.id
  policy = data.aws_iam_policy_document.tf_apply_prod.json
}
