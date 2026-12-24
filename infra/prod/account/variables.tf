variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "aws_profile" {
  description = "Named AWS CLI profile. Null (the default) uses the environment: AWS_PROFILE locally, OIDC credentials in CI."
  type        = string
  default     = null
}

variable "project_name" {
  type    = string
  default = "bgm-looper"
}

variable "github_repo" {
  description = "owner/repo of this project on GitHub, for Vercel git integration"
  type        = string
}

variable "openrouter_model" {
  description = "Model slug for resume extraction. A variable so switching model is config, not code — see the design spec §5.2."
  type        = string
  default     = "anthropic/claude-haiku-4.5"
}

variable "news_desk_model" {
  description = "Model slug for the News Desk's headline tagging and chat. Separate from openrouter_model so changing the resume extraction model does not change this tool."
  type        = string
  default     = "anthropic/claude-haiku-4.5"
}

# Google OAuth client for Cognito's Google sign-in, created by hand in Google Cloud
# Console (spec 2026-09-28-cognito-login-design.md §5).
variable "google_client_id" {
  type = string
}

# false only for the first apply of the pool, then back to true:
# .claude/rules/infra.md ("Cognito WebAuthn on a from-scratch apply").
variable "webauthn_enabled" {
  type    = bool
  default = true
}
