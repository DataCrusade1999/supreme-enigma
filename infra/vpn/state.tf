data "terraform_remote_state" "prod_account" {
  backend = "s3"
  config = {
    bucket = "bgm-looper-tf-state-223376380711"
    key    = "shared/terraform.tfstate"
    region = "us-east-1"
  }
}
