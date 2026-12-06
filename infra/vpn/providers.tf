provider "oci" {
  auth                = "SecurityToken"
  config_file_profile = var.oci_profile
  region              = var.region
}

provider "vercel" {
  api_token = var.vercel_api_token
}
