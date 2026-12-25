variable "aws_profile" {
  description = "Named AWS CLI profile. Null (the default) uses the environment: AWS_PROFILE=personal-dev locally (the backend reads it too), OIDC credentials in CI."
  type        = string
  default     = null
}
