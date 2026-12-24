# What infra/vpn needs from this stack, so that it can read these values instead of
# this stack's whole state, which holds secrets (#668).
resource "aws_ssm_parameter" "vpn" {
  for_each = {
    vpn_trust_anchor_arn = aws_rolesanywhere_trust_anchor.vpn.arn
    vpn_profile_arn      = aws_rolesanywhere_profile.vpn.arn
    vpn_role_arn         = aws_iam_role.vpn_agent.arn
  }

  name  = "/${var.project_name}/account/${each.key}"
  type  = "String"
  value = each.value

  # The apply role's own grant to write these is in this stack.
  depends_on = [aws_iam_role_policy.tf_apply_prod]
}
