variable "project_name" {
  type = string
}

variable "certificate_name" {
  description = "The common name of the only certificate this account's role accepts."
  type        = string

  validation {
    condition     = contains(["cms-dev", "cms-stage", "cms-prod"], var.certificate_name)
    error_message = "certificate_name must be cms-dev, cms-stage or cms-prod, the names infra/vpn/scripts/sign-vm-cert.sh signs."
  }
}

variable "trust_anchor_arn" {
  description = "The account's Roles Anywhere trust anchor for the offline CA."
  type        = string
}

variable "media_bucket_name" {
  description = "The account's picture bucket. A name, not a lookup: the app stack creates it after this one applies."
  type        = string
}

variable "backups_bucket_name" {
  description = "The bucket holding cms-backups/. Only production is backed up."
  type        = string
  default     = null
}

variable "alerts_topic_arn" {
  description = "Where certificate expiry emails go. The topic's policy has to name expiry_rule_arn."
  type        = string
}
