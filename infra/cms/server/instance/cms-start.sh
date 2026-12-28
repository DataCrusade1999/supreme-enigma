#!/usr/bin/env bash
# Runs before Strapi starts: reads this instance's parameters, and gives Strapi its secrets
# and Caddy the two API tokens. Until the tokens are written, and whenever they can't be
# read, their files are empty and Caddy refuses the API.
# shellcheck source=infra/cms/server/instance/cms-lib.sh
. "$(dirname "$0")/cms-lib.sh"

tokens=${CMS_TOKENS:-/run/cms-tokens}/$INSTANCE
put_token() { # <file> <value>: the directory's group is Caddy's
  (umask 027 && printf '%s' "$2" >"$tokens/.$1" && mv "$tokens/.$1" "$tokens/$1")
}
put_token site ''
put_token draft ''

"$here/cms-credentials.sh"
parameters=$(tool parameters /cms) || die "can't read Parameter Store"
value() { jq -r --arg name "$1" '.[$name] // ""' <<<"$parameters"; }

umask 077
env=$run/env
: >"$env.new"
for name in APP_KEYS API_TOKEN_SALT ADMIN_JWT_SECRET ENCRYPTION_KEY; do
  secret=$(value "/cms/server/$name")
  [ -n "$secret" ] || die "/cms/server/$name is not in Parameter Store"
  [[ $secret != *$'\n'* ]] || die "/cms/server/$name has more than one line"
  printf '%s=%s\n' "$name" "$secret" >>"$env.new"
done
# XDG_CONFIG_HOME: Strapi's commands want to make a folder there, and home is read-only.
cat >>"$env.new" <<ENV
MEDIA_BUCKET=$MEDIA_BUCKET
MEDIA_URL=$MEDIA_URL
AWS_CREDENTIALS_JSON=/run/aws/credentials.json
XDG_CONFIG_HOME=/tmp
ENV
if [ -n "${AWS_ENDPOINT_URL_S3:-}" ]; then echo "AWS_ENDPOINT_URL_S3=$AWS_ENDPOINT_URL_S3" >>"$env.new"; fi
mv "$env.new" "$env"

for token in site draft; do
  name=/cms/${token^^}_TOKEN
  secret=$(value "$name")
  if [[ $secret =~ ^[0-9a-f]{256}$ ]]; then
    put_token "$token" "$secret"
  else
    say "$name is missing or is not a Strapi token: Caddy refuses it until the next start"
  fi
done
