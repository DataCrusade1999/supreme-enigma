# One Strapi instance's AWS identity (#803, docs/superpowers/specs/2026-12-16-strapi-cms-design.md
# "Secrets and AWS access"). The instance signs in through IAM Roles Anywhere with a
# certificate from the offline CA. Every account trusts the same CA, so the name on the
# certificate is what keeps the dev, stage and prod instances out of each other's accounts.

terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.62"
    }
  }
}

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

data "aws_iam_policy_document" "trust" {
  statement {
    actions = ["sts:AssumeRole", "sts:TagSession", "sts:SetSourceIdentity"]

    principals {
      type        = "Service"
      identifiers = ["rolesanywhere.amazonaws.com"]
    }

    condition {
      test     = "ArnEquals"
      variable = "aws:SourceArn"
      values   = [var.trust_anchor_arn]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:PrincipalTag/x509Subject/CN"
      values   = [var.certificate_name]
    }
  }
}

# The protect-parameter-secrets SCP in the aws-org repo lets this role decrypt /cms/*,
# and knows it by this exact name. Renaming it locks the instance out of its secrets.
resource "aws_iam_role" "instance" {
  name               = "${var.project_name}-cms-instance"
  assume_role_policy = data.aws_iam_policy_document.trust.json
}

data "aws_iam_policy_document" "instance" {
  # Stored by hand. The default aws/ssm key needs no grant of its own.
  statement {
    sid     = "ReadSecrets"
    actions = ["ssm:GetParameter", "ssm:GetParametersByPath"]
    # The bare /cms is what a recursive read of the whole path is checked against.
    resources = [
      "arn:aws:ssm:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:parameter/cms",
      "arn:aws:ssm:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:parameter/cms/*",
    ]
  }

  # No s3:DeleteObjectVersion: a picture deleted by mistake, or by a compromised
  # instance, can be restored until the bucket's lifecycle rule removes the old version.
  statement {
    sid       = "Pictures"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:AbortMultipartUpload"]
    resources = ["arn:aws:s3:::${var.media_bucket_name}/*"]
  }

  statement {
    sid       = "ListPictures"
    actions   = ["s3:ListBucket"]
    resources = ["arn:aws:s3:::${var.media_bucket_name}"]
  }

  dynamic "statement" {
    for_each = var.backups_bucket_name == null ? [] : [var.backups_bucket_name]
    content {
      sid       = "ReadBackups"
      actions   = ["s3:GetObject"]
      resources = ["arn:aws:s3:::${statement.value}/cms-backups/*"]
    }
  }

  # New objects only. The data bucket keeps no old versions, so without the condition a
  # compromised instance could overwrite every backup. S3 answers 412 when the key exists;
  # an upload without the If-None-Match header is refused.
  dynamic "statement" {
    for_each = var.backups_bucket_name == null ? [] : [var.backups_bucket_name]
    content {
      sid       = "AddBackups"
      actions   = ["s3:PutObject"]
      resources = ["arn:aws:s3:::${statement.value}/cms-backups/*"]

      condition {
        test     = "Null"
        variable = "s3:if-none-match"
        values   = ["false"]
      }
    }
  }

  # The parts of a large upload can't carry that header. They create no object: the call
  # that joins them does, and it needs the header like any other write.
  dynamic "statement" {
    for_each = var.backups_bucket_name == null ? [] : [var.backups_bucket_name]
    content {
      sid       = "UploadBackupParts"
      actions   = ["s3:PutObject", "s3:AbortMultipartUpload"]
      resources = ["arn:aws:s3:::${statement.value}/cms-backups/*"]

      condition {
        test     = "Bool"
        variable = "s3:ObjectCreationOperation"
        values   = ["false"]
      }
    }
  }

  dynamic "statement" {
    for_each = var.backups_bucket_name == null ? [] : [var.backups_bucket_name]
    content {
      sid       = "ListBackups"
      actions   = ["s3:ListBucket"]
      resources = ["arn:aws:s3:::${statement.value}"]

      condition {
        test     = "StringLike"
        variable = "s3:prefix"
        values   = ["cms-backups/*"]
      }
    }
  }
}

resource "aws_iam_role_policy" "instance" {
  name   = "${var.project_name}-cms-instance"
  role   = aws_iam_role.instance.id
  policy = data.aws_iam_policy_document.instance.json
}

resource "aws_rolesanywhere_profile" "instance" {
  name             = "${var.project_name}-cms"
  role_arns        = [aws_iam_role.instance.arn]
  duration_seconds = 3600
  enabled          = true
}

# What the server's setup needs from this account (stage 4 of #671). Not secrets.
resource "aws_ssm_parameter" "server" {
  for_each = {
    cms_trust_anchor_arn = var.trust_anchor_arn
    cms_profile_arn      = aws_rolesanywhere_profile.instance.arn
    cms_role_arn         = aws_iam_role.instance.arn
  }

  name  = "/${var.project_name}/account/${each.key}"
  type  = "String"
  value = each.value
}

# --- An email when a certificate is about to expire. Roles Anywhere sends these events by
#     itself from 45 days before, for the CA and for any certificate that signs in here,
#     the VPN's included. No alarm: the 10 free ones are nearly used. ---

resource "aws_cloudwatch_event_rule" "certificate_expiry" {
  name        = "${var.project_name}-certificate-expiry"
  description = "A Roles Anywhere certificate in this account expires soon"

  event_pattern = jsonencode({
    source        = ["aws.rolesanywhere"]
    "detail-type" = ["Roles Anywhere Certificate Expiration State Change"]
  })
}

resource "aws_cloudwatch_event_target" "certificate_expiry" {
  rule = aws_cloudwatch_event_rule.certificate_expiry.name
  arn  = var.alerts_topic_arn

  input_transformer {
    input_paths = {
      account = "$.account"
      days    = "$.detail.days-to-expiry"
      issuer  = "$.detail.issuer"
      serial  = "$.detail.certificate-serial-number"
    }
    # Not jsonencode(): it writes < and > as \u003c and \u003e, which EventBridge
    # doesn't read as placeholders.
    input_template = "\"A certificate that AWS account <account> trusts for signing in expires in <days> days. Serial <serial>, issued by <issuer>. It is a server certificate or the CA itself: see docs/runbooks/vpn.md.\""
  }
}
