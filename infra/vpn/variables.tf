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
