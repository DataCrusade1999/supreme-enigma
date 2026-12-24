variable "aws_profile" {
  description = "Named AWS CLI profile. Null (the default) uses the environment: AWS_PROFILE=personal-stage locally (the backend reads it too), OIDC credentials in CI."
  type        = string
  default     = null
}

variable "google_client_id" {
  type = string
}

# false only for the first apply of the pool, then back to true:
# .claude/rules/infra.md ("Cognito WebAuthn on a from-scratch apply").
variable "webauthn_enabled" {
  type    = bool
  default = true
}
