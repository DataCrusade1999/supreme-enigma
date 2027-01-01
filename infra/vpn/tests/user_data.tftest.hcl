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

# As long as the real values, so the size below is the real one.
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
  vercel_api_token = "test"
}

run "user_data_fits" {
  command = plan

  # The size limit is oci_core_instance.vpn's own precondition, which this plan evaluates.
  # Guards the mocks: a value that didn't reach the template would make it look smaller.
  assert {
    condition     = strcontains(local.user_data, "trust-anchor/00000000-0000-0000-0000-000000000000") && strcontains(local.user_data, "profile/00000000-0000-0000-0000-000000000000") && strcontains(local.user_data, "000000000000:role/bgm-looper-vpn-agent")
    error_message = "the mocked ARNs did not reach user_data"
  }

  assert {
    condition     = length(oci_core_instance.vpn.metadata["user_data"]) < 24000
    error_message = "user_data is ${length(oci_core_instance.vpn.metadata["user_data"])} of Oracle's 32,000 bytes"
  }
}
