terraform {
  required_version = ">= 1.10.0"

  # The key is named after this stack's old path, infra/shared (#477): moving it means migrating the state.
  backend "s3" {
    bucket       = "bgm-looper-tf-state-223376380711"
    key          = "shared/terraform.tfstate"
    region       = "us-east-1"
    use_lockfile = true
  }

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.62"
    }
    vercel = {
      source  = "vercel/vercel"
      version = "~> 5.15"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.7"
    }
  }
}
