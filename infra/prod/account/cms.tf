# The production Strapi instance's AWS identity (#803). It signs in through the VPN's
# trust anchor, since the same offline CA signs both, with its own certificate name.
# The bucket names are literals because prod/account applies before prod/app (#524).
module "cms_identity" {
  source = "../../modules/cms-identity"

  project_name        = var.project_name
  certificate_name    = "cms-prod"
  trust_anchor_arn    = aws_rolesanywhere_trust_anchor.vpn.arn
  media_bucket_name   = local.cms_media_bucket_name
  backups_bucket_name = local.data_bucket_names["main"]
  alerts_topic_arn    = aws_sns_topic.budget_alerts.arn
}
