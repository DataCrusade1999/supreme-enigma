variable "region" {
  type    = string
  default = "us-sanjose-1"
}

variable "oci_profile" {
  type    = string
  default = "personal-oci"
}

# A variable, not an ephemeral read, for the reason in infra/vpn/variables.tf.
variable "vercel_api_token" {
  description = "Vercel API token, for the three DNS records; tf-as.sh fills it from Parameter Store"
  type        = string
  sensitive   = true
  ephemeral   = true
}
