locals {
  vercel_team_id = "team_bSWug4zpM7jfChbYKg7G4PMI"
}

# Over the VPN, Pi-hole gives these names the private address instead (stage 5 of #671).
resource "vercel_dns_record" "cms" {
  for_each = toset(["cms", "cms.dev", "cms.stage"])
  team_id  = local.vercel_team_id
  domain   = "ashutosh-pandey.com"
  name     = each.key
  type     = "A"
  value    = oci_core_instance.cms.public_ip
  ttl      = 300
}
