#!/usr/bin/env bash
# Signs a GitHub Actions job in to Oracle for infra/vpn and infra/cms (#673): swaps the job's GitHub
# token, plus the sign-in app's client ID and secret, for a session of about an hour, and
# writes it as the profile the stacks use on the owner's PC. Oracle picks the user from the
# token: looper-plan for pull requests and dev, looper-apply for the terraform-prod
# environment, and a refusal for anything else (aws-org's oci-ci/main.tf).
# tf-as.sh runs it under the stack's AWS role, which reads the values from Parameter Store.
# Everything it prints goes to stderr: stdout belongs to the command tf-as.sh runs.
set -euo pipefail
exec >&2
[ "${GITHUB_ACTIONS:-}" = true ] || { echo "oci-login.sh runs only in GitHub Actions: it replaces ~/.oci/config"; exit 1; }
session=$HOME/.oci/sessions/personal-oci
umask 077
mkdir -p "$session"

params=$(aws ssm get-parameters --with-decryption --output json --names \
  /bgm-looper/terraform/oci_client_id /bgm-looper/terraform/oci_client_secret \
  /bgm-looper/terraform/oci_domain_url /bgm-looper/terraform/oci_tenancy_id)
param() {
  jq -re --arg n "$1" '.Parameters[] | select(.Name == "/bgm-looper/terraform/" + $n).Value' <<<"$params" | tr -d '\r' \
    || { echo "::error::/bgm-looper/terraform/$1 is not in Parameter Store (docs/runbooks/vpn.md)" >&2; return 1; }
}
client_secret=$(param oci_client_secret)
echo "::add-mask::$client_secret"
client_id=$(param oci_client_id)
domain=$(param oci_domain_url)
tenancy=$(param oci_tenancy_id)
echo "::add-mask::$domain"
echo "::add-mask::$tenancy"

# An audience of its own, so this token is no use at AWS.
jwt=$(curl -sS --fail --max-time 30 --retry 3 -H @- "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=bgm-looper-oci" \
  <<<"Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" | jq -re .value | tr -d '\r')
echo "::add-mask::$jwt"

# Oracle ties the session to this key, so the token alone is useless.
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$session/key.pem" 2>/dev/null
openssl pkey -in "$session/key.pem" -pubout -outform DER -out "$session/public.der"

# No --fail: a refusal's body holds Oracle's reason. The secret goes in through stdin.
response=$(curl -sS --max-time 30 --retry 3 -K - \
  --data-urlencode grant_type=urn:ietf:params:oauth:grant-type:token-exchange \
  --data-urlencode requested_token_type=urn:oci:token-type:oci-upst \
  --data-urlencode "public_key=$(base64 < "$session/public.der" | tr -d '\r\n')" \
  --data-urlencode subject_token_type=jwt \
  --data-urlencode "subject_token=$jwt" \
  "$domain/oauth2/v1/token" <<<"user = \"$client_id:$client_secret\"")
token=$(jq -r '.token // empty' <<<"$response" 2>/dev/null | tr -d '\r') || token=
if [ -z "$token" ]; then
  reason=$(jq -r '[.error, .error_description] | map(select(.)) | join(": ")' <<<"$response" 2>/dev/null | tr -d '\r') || reason=
  echo "::error::Oracle refused the sign-in: ${reason:-no reason given}" | bash "$(dirname "$0")/tf-redact.sh"
  exit 1
fi
echo "::add-mask::$token"

cat > "$HOME/.oci/config" <<CONFIG
[personal-oci]
fingerprint=$(openssl md5 -c < "$session/public.der" | sed 's/.*= *//' | tr -d '\r')
key_file=$session/key.pem
tenancy=$tenancy
region=us-sanjose-1
security_token_file=$session/token
CONFIG
# Last: tf-as.sh takes this file as proof of a finished sign-in.
printf '%s' "$token" > "$session/token"
