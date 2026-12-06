variable "compartment_id" {
  description = "OCID of the vpn compartment (aws-org: terraform -chdir=oci output -raw vpn_compartment_id)"
  type        = string
}

variable "availability_domain" {
  description = "Availability domain name for the instance and subnet"
  type        = string
}

variable "ssh_public_key" {
  description = "SSH public key authorised on the instance"
  type        = string
}

variable "bastion_client_cidr" {
  description = "Initial Bastion allowlist (the owner's public IP /32); ignored after creation, scripts/ops.sh keeps it current"
  type        = string
}

variable "region" {
  type    = string
  default = "us-sanjose-1"
}

variable "oci_profile" {
  type    = string
  default = "personal-oci"
}

variable "vercel_api_token" {
  description = "Vercel API token, for the Private DNS records on ashutosh-pandey.com"
  type        = string
  sensitive   = true
}

variable "desec_domain" {
  description = "The deSEC *.dedyn.io name whose _acme-challenge TXT record answers the Let's Encrypt DNS-01 challenge for *.dns.ashutosh-pandey.com"
  type        = string
}
