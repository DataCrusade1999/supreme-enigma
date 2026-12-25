# The stage account's base (792682047320): OIDC providers and CI roles, the ECR repo,
# the alerts topic, SES and sign-in. Apply this before the stage app stack, which reads
# the parameters it publishes.
module "account" {
  source = "../../modules/nonprod-account"

  env          = "stage"
  project_name = "bgm-looper"

  # GitHub issues an *immutable* subject for this repo — GET
  # /repos/DataCrusade1999/supreme-enigma/actions/oidc/customization/sub returns
  # use_default: true, use_immutable_subject: true, and this exact sub_claim_prefix.
  # The sub therefore carries numeric owner and repo IDs rather than the plain names,
  # and the name-only form `repo:DataCrusade1999/supreme-enigma:...` is never issued, so
  # a trust policy written against it can never match. Copied verbatim from that API
  # response, like infra/prod/account's; do not rebuild it from the repo name.
  github_sub_prefix = "repo:DataCrusade1999@57610394/supreme-enigma@1313947304"

  # Vercel account slug, the personal Hobby scope. It appears in the OIDC issuer URL,
  # the aud claim and the sub claim, so it is not cosmetic.
  vercel_team_slug = "ashutosh-pandeys-projects-77cb3a00"
  # The same scope's ID. The domains API answers 403 for ashutosh-pandey.com without it.
  vercel_team_id = "team_bSWug4zpM7jfChbYKg7G4PMI"
  # A known string, not a lookup: this stack never reads production's state (spec §3).
  dns_domain = "ashutosh-pandey.com"

  alert_email          = data.aws_ssm_parameter.terraform["alert_email"].value
  google_client_id     = var.google_client_id
  google_client_secret = data.aws_ssm_parameter.terraform["google_client_secret"].value
  webauthn_enabled     = var.webauthn_enabled

  # Zoho DKIM for this subdomain, from the Zoho console (#542).
  zoho_dkim_key = "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtTU0ldVIfj3nLAVbu5XrZHgWeOzoeKRx16HfKeGDA9XLq9OFPKS955m5/EwsrHcXeGKoYYBx7YkI8RseqhgMDwsiHoeagYM7r6YZFM3zWT9CsNVdO8n0eu6H3GUWVEeMWHeWlF6Pzf0ocm4a3FUAnXr6aJ0mo/0QOYxwzjiigH1F8147S/dj5Wc0ldiZRenzY0yFuHNnPkzABudS7DVJQ6j7OzH8J48u31sKOBznjSkkMpVNMuO04WU/3ZYADuFoBR17030mlHf1LKTRjRY2cSS2bViQWINXV8vrA3JGqisk573vDNU5qg+zXt5A8RjNz1T0qeXhuj4lihM/SIHR+QIDAQAB"
}
