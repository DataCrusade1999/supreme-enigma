locals {
  vercel_team_id = "team_bSWug4zpM7jfChbYKg7G4PMI"
  dns_domain     = "ashutosh-pandey.com"
}

# Every name under dns. points at the VM. The real hostname is a secret label
# generated on the VM, so no record names it and Terraform never sees it.
resource "vercel_dns_record" "dns_wildcard" {
  team_id = local.vercel_team_id
  domain  = local.dns_domain
  name    = "*.dns"
  type    = "A"
  value   = oci_core_instance.vpn.public_ip
  ttl     = 300
}

# DNS-01 for the wildcard certificate: Let's Encrypt follows this CNAME to a deSEC
# zone, where lego writes the TXT record with a deSEC token that stays on the VM.
resource "vercel_dns_record" "dns_acme" {
  team_id = local.vercel_team_id
  domain  = local.dns_domain
  name    = "_acme-challenge.dns"
  type    = "CNAME"
  value   = "_acme-challenge.${var.desec_domain}"
  ttl     = 300
}
