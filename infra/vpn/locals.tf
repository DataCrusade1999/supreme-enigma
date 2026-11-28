locals {
  # IAM Roles Anywhere credential helper 1.8.6, Linux aarch64 build
  # (needs glibc 2.34, which Oracle Linux 9 has).
  signing_helper = {
    url    = "https://rolesanywhere.amazonaws.com/releases/1.8.6/Aarch64/Linux/Amzn2023/aws_signing_helper"
    sha256 = "b8a1800a9f483674a376170e1eabc0796a4ad3b7ac048670de9346975e9925dc"
  }
}
