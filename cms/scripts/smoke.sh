#!/usr/bin/env bash
# Runs a built CMS image and checks what the server will rely on (#798): it won't start
# without its settings, it says which build it is, it gives nothing away without a token,
# and it keeps pictures in S3 with credentials that are replaced while it runs (#829).
# Usage: smoke.sh <image> <build key>
set -euo pipefail

image=$1
key=$2
name="cms-smoke-$$"
base=http://127.0.0.1:13370
settings=(APP_KEYS API_TOKEN_SALT ADMIN_JWT_SECRET ENCRYPTION_KEY MEDIA_BUCKET MEDIA_URL AWS_CREDENTIALS_JSON)
logs=$(mktemp -d)
aws=$(mktemp -d)
chmod 755 "$aws"

for s in APP_KEYS API_TOKEN_SALT ADMIN_JWT_SECRET ENCRYPTION_KEY; do export "$s=$(openssl rand -base64 32)"; done
export MEDIA_BUCKET=smoke-media MEDIA_URL=https://pictures.example.com AWS_CREDENTIALS_JSON=/run/aws/credentials.json

failed=0
check() { # <what> <expected> <actual>
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: expected $2, got $3"; failed=1; fi
}
status() { curl -s -o /dev/null -w '%{http_code}' -m 10 "$@" || true; }

trap 'docker rm -f "$name" "$name-s3" >/dev/null 2>&1 || true; docker network rm "$name" >/dev/null 2>&1 || true; rm -rf "$logs" "$aws"' EXIT

# One container per missing setting, all at once: each has to stop by itself.
all=()
for s in "${settings[@]}"; do all+=(-e "$s"); done
declare -A pids
timeout 90 docker run --rm "${all[@]}" -e MEDIA_URL=pictures.example.com "$image" >"$logs/address" 2>&1 &
pids[address]=$!
for missing in "${settings[@]}"; do
  args=()
  for s in "${settings[@]}"; do [ "$s" = "$missing" ] || args+=(-e "$s"); done
  timeout 90 docker run --rm "${args[@]}" "$image" >"$logs/$missing" 2>&1 &
  pids[$missing]=$!
done
stopped() { # <what> <case>
  local code=0 result=stopped
  wait "${pids[$2]}" || code=$?
  if [ "$code" -eq 0 ] || [ "$code" -eq 124 ]; then result="exit $code"; tail -20 "$logs/$2"; fi
  check "$1" stopped "$result"
}
for missing in "${settings[@]}"; do stopped "without $missing it stops" "$missing"; done
stopped "with a MEDIA_URL that has no http:// or https:// it stops" address

# What the server's signing helper writes. These expire within five minutes, which is when
# the AWS SDK asks for new ones, so it reads the file again for every upload.
credentials() { # <session token>
  jq -n --arg token "$1" --arg until "$(date -u -d '+2 minutes' +%FT%TZ)" \
    '{Version: 1, AccessKeyId: "AKIAEXAMPLE", SecretAccessKey: "example", SessionToken: $token, Expiration: $until}' >"$aws/new"
  chmod 644 "$aws/new"
  mv "$aws/new" "$aws/credentials.json"
}
credentials first

docker network create "$name" >/dev/null
docker run -d --name "$name-s3" --network "$name" --network-alias fake-s3 --network-alias "$MEDIA_BUCKET.fake-s3" \
  -p 127.0.0.1:13380:9000 -v "$(cd "$(dirname "$0")" && pwd)/fake-s3.mjs:/fake-s3.mjs:ro" "$image" node /fake-s3.mjs 9000 >/dev/null

args=()
for s in "${settings[@]}"; do args+=(-e "$s"); done
docker run -d --name "$name" --network "$name" -p 127.0.0.1:13370:1337 "${args[@]}" \
  -e AWS_ENDPOINT_URL_S3=http://fake-s3:9000 -v "$aws:/run/aws:ro" "$image" >/dev/null
for _ in $(seq 60); do
  [ "$(status "$base/_health")" = 204 ] && break
  sleep 2
done
check "it is healthy" 204 "$(status "$base/_health")"
check "/api/version says which build it is" "{\"build\":\"$key\"}" "$(curl -s -m 10 "$base/api/version" || true)"
check "it does not run as root" 1000 "$(docker exec "$name" id -u || true)"
# The copy to dev and stage depends on it, and it loads parts of Strapi that serving doesn't.
exported=0; docker exec "$name" node_modules/.bin/strapi export --no-encrypt -f /tmp/export >"$logs/export" 2>&1 || exported=$?
check "content can be exported" 0 "$exported"
[ "$exported" -eq 0 ] || tail -20 "$logs/export"
check "the admin panel is in the image" 200 "$(status "$base/admin")"

check "the media list needs a token" 401 "$(status "$base/api/upload/files")"
check "an upload needs a token" 401 "$(status -X POST -F "files=@$0" "$base/api/upload")"
# 405: no such route. The Users & Permissions plugin would add one.
check "there is no sign-up" 405 "$(status -X POST -H 'Content-Type: application/json' -d '{"username":"a","email":"a@example.com","password":"Password1"}' "$base/api/auth/local/register")"

# Caddy ends TLS in front of it, and says so in this header.
https=(-H 'X-Forwarded-Proto: https')
password="Aa1$(openssl rand -hex 12)"
docker exec "$name" node_modules/.bin/strapi admin:create-user --email=owner@example.com --password="$password" --firstname=Owner >"$logs/user" 2>&1 || tail -20 "$logs/user"
login=$(curl -s -m 10 -D "$logs/login" "${https[@]}" --json "{\"email\":\"owner@example.com\",\"password\":\"$password\"}" "$base/admin/login" || true)
token=$(jq -r '.data.token // .data.accessToken // empty' <<<"$login" || true)
check "the owner can sign in" yes "$([ -n "$token" ] && echo yes || echo no)"
check "the sign-in cookie is only for HTTPS" yes "$(grep -i '^set-cookie:' "$logs/login" | grep -qi '; *secure' && echo yes || echo no)"
policy=$(curl -s -m 10 -o /dev/null -D - "$base/admin" | grep -i '^content-security-policy:' || true)
for from in "$MEDIA_URL" https://market-assets.strapi.io; do
  check "the admin panel may show pictures from $from" yes "$(grep -q "img-src[^;]* $from" <<<"$policy" && echo yes || echo no)"
done

base64 -d >"$logs/dot.png" <<<iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==
upload() { curl -s -m 30 "${https[@]}" -H "Authorization: Bearer $token" -F "files=@$logs/dot.png;type=image/png" "$base/upload" | jq -r '.[0].url' || true; }
requests() { curl -s -m 10 http://127.0.0.1:13380/_requests; }
url=$(upload)
check "a picture gets CloudFront's address" "$MEDIA_URL" "${url%/*}"
check "it goes to its bucket, with no ACL" "[\"PUT\",\"smoke-media\",\"/${url##*/}\",\"first\",null]" "$(requests | jq -c '.[-1] | [.method, .bucket, .path, .token, .acl]')"
credentials second
upload >/dev/null
check "new credentials are used without a restart" second "$(requests | jq -r '.[-1].token')"

[ "$failed" -eq 0 ] || { echo "--- the container's log"; docker logs "$name" 2>&1 | tail -60; }
exit "$failed"
