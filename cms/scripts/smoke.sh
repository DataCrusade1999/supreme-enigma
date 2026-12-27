#!/usr/bin/env bash
# Runs a built CMS image and checks what the server will rely on (#798): it won't start
# without its secrets, it says which build it is, and it gives nothing away without a token.
# Usage: smoke.sh <image> <build key>
set -euo pipefail

image=$1
key=$2
name="cms-smoke-$$"
base=http://127.0.0.1:13370
secrets=(APP_KEYS API_TOKEN_SALT ADMIN_JWT_SECRET ENCRYPTION_KEY)
logs=$(mktemp -d)

for s in "${secrets[@]}"; do export "$s=$(openssl rand -base64 32)"; done

failed=0
check() { # <what> <expected> <actual>
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: expected $2, got $3"; failed=1; fi
}
status() { curl -s -o /dev/null -w '%{http_code}' -m 10 "$@" || true; }

trap 'docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$logs"' EXIT

# One container per missing secret, all at once: each has to stop by itself.
declare -A pids
for missing in "${secrets[@]}"; do
  args=()
  for s in "${secrets[@]}"; do [ "$s" = "$missing" ] || args+=(-e "$s"); done
  timeout 90 docker run --rm "${args[@]}" "$image" >"$logs/$missing" 2>&1 &
  pids[$missing]=$!
done
for missing in "${secrets[@]}"; do
  code=0; wait "${pids[$missing]}" || code=$?
  if [ "$code" -ne 0 ] && [ "$code" -ne 124 ]; then result=stopped; else result="exit $code"; tail -20 "$logs/$missing"; fi
  check "without $missing it stops" stopped "$result"
done

args=()
for s in "${secrets[@]}"; do args+=(-e "$s"); done
docker run -d --name "$name" -p 127.0.0.1:13370:1337 "${args[@]}" "$image" >/dev/null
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

refused() { # <what> <curl arguments...>
  local what=$1 code; shift
  code=$(status "$@")
  case "$code" in 401 | 403 | 404 | 405) code=refused ;; esac
  check "$what is refused" refused "$code"
}
refused "the media list without a token" "$base/api/upload/files"
refused "an upload without a token" -X POST -F "files=@$0" "$base/api/upload"
refused "sign-up" -X POST -H 'Content-Type: application/json' -d '{"username":"a","email":"a@example.com","password":"Password1"}' "$base/api/auth/local/register"
refused "remote transfer" "$base/admin/transfer/runner/push"

[ "$failed" -eq 0 ] || { echo "--- the container's log"; docker logs "$name" 2>&1 | tail -60; }
exit "$failed"
