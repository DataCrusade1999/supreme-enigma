# --- Alerts: the topic the app stack's invocation alarm and the Parameter Store rule
#     below publish to. No project budget here: the aws-org repo's $2 account budget covers this account. ---

resource "aws_sns_topic" "budget_alerts" {
  name = "${var.project_name}-budget-alerts"
}

resource "aws_sns_topic_subscription" "budget_alerts_email" {
  topic_arn = aws_sns_topic.budget_alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

resource "aws_sns_topic_policy" "budget_alerts" {
  arn = aws_sns_topic.budget_alerts.arn

  # This policy REPLACES the default SNS topic policy rather than adding to it, so every
  # publisher has to be named here. The cloudwatch statement is what lets
  # aws_cloudwatch_metric_alarm.lambda_invocation_rate deliver — without it the alarm
  # still transitions to ALARM and simply notifies nobody, which is the same silent
  # failure mode as an unconfirmed email subscription. No budget publishes here.
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "CloudWatchAlarmsPublish"
        Effect    = "Allow"
        Principal = { Service = "cloudwatch.amazonaws.com" }
        Action    = "SNS:Publish"
        Resource  = aws_sns_topic.budget_alerts.arn
        Condition = {
          StringEquals = { "aws:SourceAccount" = local.account_id }
        }
      },
      {
        Sid       = "EventBridgePublish"
        Effect    = "Allow"
        Principal = { Service = "events.amazonaws.com" }
        Action    = "SNS:Publish"
        Resource  = aws_sns_topic.budget_alerts.arn
        Condition = {
          ArnEquals = { "aws:SourceArn" = [aws_cloudwatch_event_rule.parameter_changes.arn, module.cms_identity.expiry_rule_arn] }
        }
      }
    ]
  })
}

# --- Parameter Store changes (#669): an email whenever a parameter is created, changed,
#     relabelled or deleted in this account. EventBridge charges nothing for AWS service
#     events, and a rule doesn't count against the 10 free CloudWatch alarms. ---

resource "aws_cloudwatch_event_rule" "parameter_changes" {
  name        = "${var.project_name}-parameter-changes"
  description = "Any Parameter Store change in this account"

  event_pattern = jsonencode({
    source        = ["aws.ssm"]
    "detail-type" = ["Parameter Store Change"]
  })
}

resource "aws_cloudwatch_event_target" "parameter_changes" {
  rule = aws_cloudwatch_event_rule.parameter_changes.name
  arn  = aws_sns_topic.budget_alerts.arn

  input_transformer {
    input_paths = {
      name      = "$.detail.name"
      operation = "$.detail.operation"
      time      = "$.time"
      account   = "$.account"
    }
    # Not jsonencode(): it writes < and > as \u003c and \u003e, which EventBridge
    # doesn't read as placeholders.
    input_template = "\"Parameter Store, ${var.env} (<account>): <operation> <name> at <time>. If neither you nor a Terraform run did this, look it up in CloudTrail.\""
  }
}
