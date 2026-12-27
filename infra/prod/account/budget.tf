# --- Cost guardrails ---

resource "aws_sns_topic" "budget_alerts" {
  name = "${var.project_name}-budget-alerts"
}

resource "aws_sns_topic_subscription" "budget_alerts_email" {
  topic_arn = aws_sns_topic.budget_alerts.arn
  protocol  = "email"
  endpoint  = data.aws_ssm_parameter.terraform["alert_email"].value
}

resource "aws_sns_topic_policy" "budget_alerts" {
  arn = aws_sns_topic.budget_alerts.arn

  # This policy REPLACES the default SNS topic policy rather than adding to it, so every
  # publisher has to be named here. The cloudwatch statement is what lets
  # aws_cloudwatch_metric_alarm.lambda_invocation_rate deliver — without it the alarm
  # still transitions to ALARM and simply notifies nobody, which is the same silent
  # failure mode as an unconfirmed email subscription.
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "BudgetsPublish"
        Effect    = "Allow"
        Principal = { Service = "budgets.amazonaws.com" }
        Action    = "SNS:Publish"
        Resource  = aws_sns_topic.budget_alerts.arn
        Condition = {
          StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id }
        }
      },
      {
        Sid       = "CloudWatchAlarmsPublish"
        Effect    = "Allow"
        Principal = { Service = "cloudwatch.amazonaws.com" }
        Action    = "SNS:Publish"
        Resource  = aws_sns_topic.budget_alerts.arn
        Condition = {
          StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id }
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

# Measured baseline for this project is $0.11-$0.28/month (design spec §9). A $5 cap is
# roughly 20x headroom — high enough not to cry wolf, low enough to catch a runaway.
#
# Deliberately NOT filtered by tag: it caps the whole account, untagged resources
# included. Every resource here carries `app = bgm-looper` (default_tags, #396), and the
# personal AWS organization's `app-bgm-looper` budget filters on that tag.
resource "aws_budgets_budget" "project" {
  name         = "${var.project_name}-monthly-cap"
  budget_type  = "COST"
  limit_amount = "5.0"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator       = "GREATER_THAN"
    threshold                 = 80
    threshold_type            = "PERCENTAGE"
    notification_type         = "ACTUAL"
    subscriber_sns_topic_arns = [aws_sns_topic.budget_alerts.arn]
  }

  notification {
    comparison_operator       = "GREATER_THAN"
    threshold                 = 100
    threshold_type            = "PERCENTAGE"
    notification_type         = "ACTUAL"
    subscriber_sns_topic_arns = [aws_sns_topic.budget_alerts.arn]
  }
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
    input_template = "\"Parameter Store, production (<account>): <operation> <name> at <time>. If neither you nor a Terraform run did this, look it up in CloudTrail.\""
  }
}
