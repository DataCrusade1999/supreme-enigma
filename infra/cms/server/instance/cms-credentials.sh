#!/usr/bin/env bash
# Signs in to this instance's AWS account with its certificate and leaves the credentials
# where Strapi and cms-tool.py read them. They last an hour; a timer runs this every 30
# minutes, and cms-start.sh before each start.
# shellcheck source=infra/cms/server/instance/cms-lib.sh
. "$(dirname "$0")/cms-lib.sh"

umask 077
new=$(mktemp "$run/aws/.new.XXXXXX")
trap 'rm -f "$new"' EXIT
aws_signing_helper credential-process --region us-east-1 \
  --certificate "$HOME/aws/cert.pem" --private-key "$HOME/aws/key.pem" \
  --trust-anchor-arn "$TRUST_ANCHOR_ARN" --profile-arn "$PROFILE_ARN" --role-arn "$ROLE_ARN" >"$new"
jq -e '.AccessKeyId and .SecretAccessKey and .SessionToken and .Expiration' "$new" >/dev/null ||
  die "AWS gave no usable credentials"
mv "$new" "$AWS_CREDENTIALS_FILE"
