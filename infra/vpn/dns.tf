locals {
  vercel_team_id = "team_bSWug4zpM7jfChbYKg7G4PMI"
  dns_domain     = "ashutosh-pandey.com"
  # A deSEC zone that holds only the DNS-01 TXT record (deSEC stopped new
  # .dedyn.io names in 2026, so the zone is a subdomain delegated from Vercel).
  acme_zone = "acme.${local.dns_domain}"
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

# DNS-01 for the wildcard certificate: Let's Encrypt follows this CNAME to the deSEC
# zone, where lego writes the TXT record with a deSEC token that stays on the VM.
resource "vercel_dns_record" "dns_acme" {
  team_id = local.vercel_team_id
  domain  = local.dns_domain
  name    = "_acme-challenge.dns"
  type    = "CNAME"
  value   = "_acme-challenge.${local.acme_zone}"
  ttl     = 300
}

# Delegates the zone to deSEC's name servers.
resource "vercel_dns_record" "acme_ns" {
  for_each = toset(["ns1.desec.io", "ns2.desec.org"])
  team_id  = local.vercel_team_id
  domain   = local.dns_domain
  name     = "acme"
  type     = "NS"
  value    = each.value
  ttl      = 3600
}
