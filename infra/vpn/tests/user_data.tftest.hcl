# A plan against mocked providers: no Oracle, AWS or Vercel credentials (#733). It
# catches user_data growing past OCI's limit, which `validate` cannot see and which
# otherwise shows only in a local plan.

mock_provider "oci" {
  mock_data "oci_core_images" {
    defaults = {
      images = [{ id = "ocid1.image.oc1.us-sanjose-1.test" }]
    }
  }
}

mock_provider "vercel" {}

# Same length as the real values, because user_data is within 200 bytes of the limit.
mock_provider "aws" {
  override_data {
    target = data.aws_ssm_parameter.account["vpn_profile_arn"]
    values = { insecure_value = "arn:aws:rolesanywhere:us-east-1:000000000000:profile/00000000-0000-0000-0000-000000000000" }
  }
  override_data {
    target = data.aws_ssm_parameter.account["vpn_trust_anchor_arn"]
    values = { insecure_value = "arn:aws:rolesanywhere:us-east-1:000000000000:trust-anchor/00000000-0000-0000-0000-000000000000" }
  }
  override_data {
    target = data.aws_ssm_parameter.account["vpn_role_arn"]
    values = { insecure_value = "arn:aws:iam::000000000000:role/bgm-looper-vpn-agent" }
  }
}

variables {
  compartment_id      = "ocid1.compartment.oc1..test"
  availability_domain = "test:US-SANJOSE-1-AD-1"
  ssh_public_key      = "ssh-ed25519 test"
  bastion_client_cidr = "203.0.113.1/32"
  vercel_api_token    = "test"
}

run "user_data_fits" {
  command = plan

  # The instance's own precondition checks this too; here the failure names the size.
  assert {
    condition     = length(base64encode(local.user_data)) <= 32000
    error_message = "user_data is ${length(base64encode(local.user_data))} bytes; OCI's limit is 32,000"
  }

  # Guards the mocks: a value that didn't reach the template would make it look smaller.
  assert {
    condition     = strcontains(local.user_data, "trust-anchor/00000000-0000-0000-0000-000000000000") && strcontains(local.user_data, "profile/00000000-0000-0000-0000-000000000000") && strcontains(local.user_data, "000000000000:role/bgm-looper-vpn-agent")
    error_message = "the mocked ARNs did not reach user_data"
  }
}
