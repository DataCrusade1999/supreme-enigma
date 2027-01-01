# Only reads parameters. Credentials come from AWS_PROFILE, like the backend's.
provider "aws" {
  region              = "us-east-1"
  allowed_account_ids = ["223376380711"]
}

provider "oci" {
  auth                = "SecurityToken"
  config_file_profile = var.oci_profile
  region              = var.region
}

provider "vercel" {
  api_token = one(ephemeral.aws_ssm_parameter.vercel_api_token[*].value)
}
