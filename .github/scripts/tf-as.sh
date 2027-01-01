#!/usr/bin/env bash
# Runs a command with the AWS credentials of one stack's role, assumed through the
# job's GitHub OIDC token (the job needs `id-token: write`). One session per call,
# because the token is short-lived and each terraform process would otherwise
# assume again. The role comes from tf-stacks.sh; nothing here is printed. The mask
# commands go to stderr: stdout belongs to the wrapped command (`terraform show -json`).
# It refuses to run when TF_VAR_alert_email, the copy of the owner's address that Actions
# masks and the workflow redacts, is not the stored one: the public logs would show it (#726).
# For vpn and cms, the Oracle stacks, it also signs in to Oracle, once per job because a
# session outlives the job, passes in the Vercel token, and hides Oracle IDs and the owner's home IP in the output (#673).
# Usage: tf-as.sh <stack> <plan|apply> <command...>
set -euo pipefail
stack=$1
mode=$2
arn=$(bash "$(dirname "$0")/tf-stacks.sh" role "$stack" "$mode")

token=$(curl -sS -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
  "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=sts.amazonaws.com" | jq -r .value)
echo "::add-mask::$token" >&2
creds=$(aws sts assume-role-with-web-identity --region us-east-1 --role-arn "$arn" \
  --role-session-name "gha-${GITHUB_RUN_ID}-${stack//\//-}" \
  --web-identity-token "$token" --duration-seconds 3600 \
  --query Credentials --output json)

AWS_ACCESS_KEY_ID=$(jq -r .AccessKeyId <<<"$creds")
AWS_SECRET_ACCESS_KEY=$(jq -r .SecretAccessKey <<<"$creds")
AWS_SESSION_TOKEN=$(jq -r .SessionToken <<<"$creds")
echo "::add-mask::$AWS_ACCESS_KEY_ID" >&2
echo "::add-mask::$AWS_SECRET_ACCESS_KEY" >&2
echo "::add-mask::$AWS_SESSION_TOKEN" >&2
export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN AWS_REGION=us-east-1
unset AWS_PROFILE AWS_ROLE_ARN

stored=$(aws ssm get-parameter --name /bgm-looper/terraform/alert_email --with-decryption \
  --query Parameter.Value --output text)
if [ "$stored" != "${TF_VAR_alert_email:-}" ]; then
  echo "::error::The repository secret TF_VAR_ALERT_EMAIL is not the stored alert_email for $stack, so the public logs would show the address. Set both to the same value (docs/runbooks/infra-apply-teardown.md)." >&2
  exit 1
fi
case "$stack" in vpn | cms) ;; *) exec "${@:3}" ;; esac

TF_VAR_vercel_api_token=$(aws ssm get-parameter --name /bgm-looper/terraform/vercel_api_token \
  --with-decryption --query Parameter.Value --output text)
echo "::add-mask::$TF_VAR_vercel_api_token" >&2
export TF_VAR_vercel_api_token

[ -f "$HOME/.oci/sessions/personal-oci/token" ] || bash "$(dirname "$0")/oci-login.sh"
redact="$(dirname "$0")/tf-redact.sh"
exec 3> >(bash "$redact" >&2)
redact_pid=$!
rc=0
"${@:3}" 2>&3 3>&- | bash "$redact" 3>&- || rc=$?
exec 3>&-
wait "$redact_pid"
exit "$rc"
