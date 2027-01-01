variable "region" {
  type    = string
  default = "us-sanjose-1"
}

variable "oci_profile" {
  type    = string
  default = "personal-oci"
}

variable "read_vercel_token" {
  description = "Only tests turn this off: Terraform can't mock an ephemeral resource"
  type        = bool
  default     = true
}
