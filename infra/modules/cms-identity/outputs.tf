output "expiry_rule_arn" {
  value = aws_cloudwatch_event_rule.certificate_expiry.arn
}
