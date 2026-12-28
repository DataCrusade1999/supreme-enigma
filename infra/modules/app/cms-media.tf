# The CMS's pictures (#803, docs/superpowers/specs/2026-12-16-strapi-cms-design.md "Media"):
# a private bucket that only its CloudFront distribution reads. The Strapi instance writes
# to it with the role in infra/modules/cms-identity, which names this bucket.
#
# The distribution is on CloudFront's Free flat-rate plan: $0, no overage charges and a
# credit for 5 GB of S3 storage. What the plan allows shapes this file: AWS's managed
# cache and header policies only, at most five web ACL rules, no custom block responses
# and no request logs. While the plan is on, AWS refuses to delete the distribution or
# change which web ACL it uses.

resource "aws_s3_bucket" "cms_media" {
  bucket = "${var.project_name}-cms-media${local.suffix}-${data.aws_caller_identity.current.account_id}"
}

resource "aws_s3_bucket_public_access_block" "cms_media" {
  bucket                  = aws_s3_bucket.cms_media.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "cms_media" {
  bucket = aws_s3_bucket.cms_media.id

  versioning_configuration {
    status = "Enabled"
  }
}

# S3 has no size limit of its own, so old versions go after 30 days to stay far below the
# 5 GB credit. Current pictures never expire.
resource "aws_s3_bucket_lifecycle_configuration" "cms_media" {
  bucket = aws_s3_bucket.cms_media.id

  rule {
    id     = "expire-old-versions"
    status = "Enabled"
    filter {}

    noncurrent_version_expiration {
      noncurrent_days = 30
    }
    expiration {
      expired_object_delete_marker = true
    }
    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }

  depends_on = [aws_s3_bucket_versioning.cms_media]
}

data "aws_iam_policy_document" "cms_media" {
  statement {
    sid       = "CloudFrontReads"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.cms_media.arn}/*"]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceArn"
      values   = [aws_cloudfront_distribution.cms_media.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "cms_media" {
  bucket = aws_s3_bucket.cms_media.id
  policy = data.aws_iam_policy_document.cms_media.json

  depends_on = [aws_s3_bucket_public_access_block.cms_media]
}

resource "aws_cloudfront_origin_access_control" "cms_media" {
  name                              = "${var.project_name}-cms-media${local.suffix}"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# The plan requires a web ACL. It costs about a cent an hour whenever no plan covers it,
# so never leave one behind without its subscription.
resource "aws_wafv2_web_acl" "cms_media" {
  name        = "${var.project_name}-cms-media${local.suffix}"
  description = "Required by the CloudFront Free plan"
  scope       = "CLOUDFRONT"

  default_action {
    allow {}
  }

  rule {
    name     = "aws-ip-reputation"
    priority = 0

    override_action {
      none {}
    }

    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesAmazonIpReputationList"
        vendor_name = "AWS"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "aws-ip-reputation"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${var.project_name}-cms-media${local.suffix}"
    sampled_requests_enabled   = true
  }
}

data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

# Strapi's picture editor and video previews load files with CORS, so they need its header.
data "aws_cloudfront_response_headers_policy" "security" {
  name = "Managed-CORS-and-SecurityHeadersPolicy"
}

resource "aws_cloudfront_distribution" "cms_media" {
  comment         = "Pictures for the ${var.env} CMS"
  enabled         = true
  is_ipv6_enabled = true
  http_version    = "http2and3"
  web_acl_id      = aws_wafv2_web_acl.cms_media.arn

  origin {
    origin_id                = "cms-media"
    domain_name              = aws_s3_bucket.cms_media.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.cms_media.id
  }

  default_cache_behavior {
    target_origin_id           = "cms-media"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    viewer_protocol_policy     = "redirect-to-https"
    compress                   = true
    cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
    response_headers_policy_id = data.aws_cloudfront_response_headers_policy.security.id
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }
}

# Leave approval_mode out (importing with it set forces a replacement,
# hashicorp/terraform-provider-aws#50494) and never change plan_tier: the organization's
# deny-paid-cloudfront-plans policy refuses plan updates.
resource "aws_pricingplanmanager_subscription" "cms_media" {
  plan_family = "CloudFront"
  plan_tier   = "FREE"

  resource_arns = [
    aws_cloudfront_distribution.cms_media.arn,
    aws_wafv2_web_acl.cms_media.arn,
  ]
}
