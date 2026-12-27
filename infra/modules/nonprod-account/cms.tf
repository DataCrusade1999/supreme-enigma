# This environment's Strapi instance's AWS identity (#803). The trust anchor holds the
# public certificate of the offline CA that also signs the VPN's certificate.
resource "aws_rolesanywhere_trust_anchor" "cms" {
  name    = "${var.project_name}-cms"
  enabled = true

  source {
    source_type = "CERTIFICATE_BUNDLE"
    source_data {
      x509_certificate_data = file("${path.module}/../../prod/account/vpn-ca.pem")
    }
  }
}

module "cms_identity" {
  source = "../cms-identity"

  project_name     = var.project_name
  certificate_name = "cms-${var.env}"
  trust_anchor_arn = aws_rolesanywhere_trust_anchor.cms.arn
  # A literal because this stack applies before the app stack, which creates the bucket.
  media_bucket_name = "${var.project_name}-cms-media-${var.env}-${local.account_id}"
  alerts_topic_arn  = aws_sns_topic.budget_alerts.arn
}
