# Probe for Private DNS over TLS (#655): every 5 minutes a Lambda checks the VM's DoT
# endpoint and publishes bgm-looper/dns Healthy (1 or 0); one alarm emails through the
# budget-alerts topic. The table ARN is a literal because prod/account applies before
# prod/app (#524). Only probe.py ships: the zip is built from that one file.

locals {
  dns_probe_name = "${var.project_name}-dns-probe"
  vpn_table_arn  = "arn:aws:dynamodb:${var.aws_region}:${local.account_id}:table/${var.project_name}-vpn"
}

data "archive_file" "dns_probe" {
  type        = "zip"
  source_file = "${path.module}/dns-probe/probe.py"
  output_path = "${path.module}/.build/dns-probe.zip"
}

data "aws_iam_policy_document" "dns_probe_trust" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "dns_probe" {
  name               = local.dns_probe_name
  assume_role_policy = data.aws_iam_policy_document.dns_probe_trust.json
}

data "aws_iam_policy_document" "dns_probe" {
  statement {
    sid       = "ReadDnsItem"
    actions   = ["dynamodb:GetItem"]
    resources = [local.vpn_table_arn]

    condition {
      test     = "ForAllValues:StringEquals"
      variable = "dynamodb:LeadingKeys"
      values   = ["dns"]
    }
  }

  statement {
    sid       = "PublishHealthy"
    actions   = ["cloudwatch:PutMetricData"]
    resources = ["*"]

    condition {
      test     = "StringEquals"
      variable = "cloudwatch:namespace"
      values   = ["bgm-looper/dns"]
    }
  }

  statement {
    sid       = "WriteOwnLogs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.dns_probe.arn}:*"]
  }
}

resource "aws_iam_role_policy" "dns_probe" {
  name   = local.dns_probe_name
  role   = aws_iam_role.dns_probe.id
  policy = data.aws_iam_policy_document.dns_probe.json
}

resource "aws_cloudwatch_log_group" "dns_probe" {
  name              = "/aws/lambda/${local.dns_probe_name}"
  retention_in_days = 14
}

resource "aws_lambda_function" "dns_probe" {
  function_name    = local.dns_probe_name
  role             = aws_iam_role.dns_probe.arn
  runtime          = "python3.12"
  architectures    = ["arm64"]
  handler          = "probe.handler"
  memory_size      = 128
  timeout          = 30
  filename         = data.archive_file.dns_probe.output_path
  source_code_hash = data.archive_file.dns_probe.output_base64sha256

  environment {
    variables = {
      TABLE = "${var.project_name}-vpn"
    }
  }

  depends_on = [aws_cloudwatch_log_group.dns_probe, aws_iam_role_policy.dns_probe]
}

resource "aws_cloudwatch_event_rule" "dns_probe" {
  name                = local.dns_probe_name
  schedule_expression = "rate(5 minutes)"
}

resource "aws_cloudwatch_event_target" "dns_probe" {
  rule = aws_cloudwatch_event_rule.dns_probe.name
  arn  = aws_lambda_function.dns_probe.arn
}

resource "aws_lambda_permission" "dns_probe" {
  statement_id  = "AllowEventBridge"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.dns_probe.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.dns_probe.arn
}

# Missing data is breaching, so a dead probe pages; the probe reports Healthy 0 for
# an item over an hour old ("stale report"), so a dead collector or agent pages too.
resource "aws_cloudwatch_metric_alarm" "dns_unhealthy" {
  alarm_name          = "${var.project_name}-dns-unhealthy"
  namespace           = "bgm-looper/dns"
  metric_name         = "Healthy"
  statistic           = "Minimum"
  period              = 300
  evaluation_periods  = 2
  datapoints_to_alarm = 2
  threshold           = 1
  comparison_operator = "LessThanThreshold"
  treat_missing_data  = "breaching"
  alarm_actions       = [aws_sns_topic.budget_alerts.arn]
  ok_actions          = [aws_sns_topic.budget_alerts.arn]

  alarm_description = "Private DNS is down, its certificate expires within 14 days, it is running on the Quad9 backup, or the VM stopped reporting. /tools/dns and the bgm-looper-dns-probe log say which. Phone offline? Set Private DNS to Off or Automatic. Runbook: docs/runbooks/vpn.md, Private DNS."
}
