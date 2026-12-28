#!/usr/bin/env bash
# Checks what the internet can and can't reach on the CMS server (#829), with the real
# Caddy and the rules that ship; only the certificate is swapped. Behind it, a stand-in for
# Strapi answers with what reached it. Needs sudo, for port 443 and /run/cms-tokens, so it
# is for CI (cms-server.yml), not for a machine in use.
# Usage: check-rules.sh <caddy>
set -uo pipefail

caddy=$1
here=$(cd "$(dirname "$0")" && pwd)
dir=$(mktemp -d)
tokens=/run/cms-tokens
vpn=127.0.0.2     # stands for the VPN server's private address
internet=127.0.0.3 # stands for anyone else
pids=()
trap 'kill "${pids[@]}" 2>/dev/null; sudo rm -rf "$tokens"; rm -rf "$dir"' EXIT

failed=0
check() { # <what> <expected> <actual>
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: expected '$2', got '$3'"; failed=1; fi
}

sudo sysctl -q net.ipv4.ip_unprivileged_port_start=443
for i in dev stage prod; do
  sudo install -d -o "$USER" "$tokens" "$tokens/$i"
  openssl rand -hex 128 >"$tokens/$i/site"
  openssl rand -hex 128 >"$tokens/$i/draft"
done
site=$(<"$tokens/dev/site")
draft=$(<"$tokens/dev/draft")

# Answers "<port> <method> <path as it arrived> <X-Forwarded-For>".
cat >"$dir/strapi.py" <<'P'
import sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

class Handler(BaseHTTPRequestHandler):
    def answer(self):
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        body = f"{self.server.server_port} {self.command} {self.path} {self.headers.get('X-Forwarded-For')}".encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    do_GET = do_POST = do_PUT = do_DELETE = do_PATCH = do_OPTIONS = answer
    def log_message(self, *args): pass

for port in (13371, 13372, 13373):
    threading.Thread(target=ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever).start()
P
python3 "$dir/strapi.py" &
pids+=($!)

export VPN_PRIVATE_IP=$vpn XDG_DATA_HOME="$dir/data" XDG_CONFIG_HOME="$dir/config"
"$caddy" validate --config "$here/Caddyfile" >"$dir/validate" 2>&1
check "Caddy accepts the files as they ship" 0 $?
[ "$failed" -eq 0 ] || tail -5 "$dir/validate"
"$caddy" adapt --config "$here/Caddyfile" 2>/dev/null >"$dir/adapted"
check "Let's Encrypt is never asked for the HTTP challenge" '[true]' "$(jq -c '[.. | .challenges? | .http?.disabled // empty] | unique' "$dir/adapted")"
check "only port 443 is opened" '[":443"]' "$(jq -c '[.apps.http.servers[].listen[]]' "$dir/adapted")"

mkdir "$dir/caddy"
cp "$here/Caddyfile" "$here/site.caddy" "$dir/caddy/"
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 1 -subj /CN=test \
  -addext 'subjectAltName=DNS:cms.ashutosh-pandey.com,DNS:cms.dev.ashutosh-pandey.com,DNS:cms.stage.ashutosh-pandey.com' \
  -keyout "$dir/key.pem" -out "$dir/cert.pem" 2>/dev/null
printf '(cms_tls) {\n\ttls %s %s\n}\n' "$dir/cert.pem" "$dir/key.pem" >"$dir/caddy/tls.caddy"
"$caddy" run --config "$dir/caddy/Caddyfile" >"$dir/log" 2>&1 &
pids+=($!)

# Prints the status, then what Strapi saw, if anything reached it.
ask() { # <from> <host> <path> [curl arguments]
  local from=$1 host=$2 path=$3
  shift 3
  curl -ksg -m 10 --path-as-is --interface "$from" --resolve "$host:443:127.0.0.1" \
    -w '\n%{http_code}' "$@" "https://$host$path" | awk 'NR==1{body=$0} {last=$0} END{print last (NR>1 && body!="" ? " " body : "")}'
}
dev=cms.dev.ashutosh-pandey.com
bearer() { printf 'Authorization: Bearer %s' "$1"; }
expect() { # <what> <expected> <path> [curl arguments]: a request to dev from the internet
  local what=$1 expected=$2 path=$3
  shift 3
  check "$what" "$expected" "$(ask $internet $dev "$path" "$@")"
}
reaches() { # <what> <path> [curl arguments]: it gets to Strapi unchanged
  local what=$1 path=$2
  shift 2
  expect "$what" "200 13371 GET $path $internet" "$path" "$@"
}

for _ in $(seq 50); do [ "$(ask $internet $dev /)" = 404 ] && break; sleep 0.2; done

echo "--- tokens"
expect "no token" 401 /api/pages
expect "an empty token" 401 /api/pages -H 'Authorization: Bearer '
expect "a wrong token" 401 /api/pages -H "$(bearer "$(openssl rand -hex 128)")"
expect "stage's token" 401 /api/pages -H "$(bearer "$(<$tokens/stage/site)")"
expect "the token without Bearer" 401 /api/pages -H "Authorization: $site"
expect "the start of the token" 401 /api/pages -H "$(bearer "${site:0:200}")"
reaches "the site's token" /api/pages -H "$(bearer "$site")"
check "each host has its own instance: stage" "200 13372 GET /api/pages $internet" \
  "$(ask $internet cms.stage.ashutosh-pandey.com /api/pages -H "$(bearer "$(<$tokens/stage/site)")")"
check "each host has its own instance: prod" "200 13373 GET /api/pages $internet" \
  "$(ask $internet cms.ashutosh-pandey.com /api/pages -H "$(bearer "$(<$tokens/prod/site)")")"
check "dev's token on prod's address, asked for as dev" 421 \
  "$(ask $internet $dev /api/pages -H 'Host: cms.ashutosh-pandey.com' -H "$(bearer "$site")")"

echo "--- drafts"
as_site=(-H "$(bearer "$site")")
for query in 'status=published' 'populate=*&status=published' 'filters[slug][$eq]=status' \
  'filters%5Bslug%5D%5B%24eq%5D=draft&pagination%5Bpage%5D=2' 'sort=title:asc&fields[0]=title'; do
  reaches "with the site's token: ?$query" "/api/posts?$query" "${as_site[@]}"
done
for query in 'status=draft' 'status=' 'status' 'status=Published' 'status=published%20' 'status=published&status=draft' \
  'status=draft&status=published' 'status[]=draft' 'status[$eq]=draft' 'status[0]=draft' '[status]=draft' 'STATUS=draft' \
  '%73tatus=draft' '%73%74%61%74%75%73=draft' 'statu%73=draft' 'status%5B%5D=draft' 'a=b&status=draft' '&&status=draft'; do
  expect "refused with the site's token: ?$query" 403 "/api/posts?$query" "${as_site[@]}"
done
reaches "with the draft token: ?status=draft" '/api/posts?status=draft' -H "$(bearer "$draft")"
reaches "with the draft token: no status" /api/posts -H "$(bearer "$draft")"

echo "--- methods and paths"
for method in POST PUT DELETE PATCH OPTIONS; do
  expect "$method" 405 /api/pages -X $method "${as_site[@]}"
done
check "HEAD" 405 "$(curl -ksI -m 10 --interface $internet --resolve "$dev:443:127.0.0.1" -o /dev/null -w '%{http_code}' "${as_site[@]}" "https://$dev/api/pages")"
expect "the version is open, without its query" "200 13371 GET /api/version $internet" '/api/version?status=draft'
expect "only by GET" 405 /api/version -X POST
for path in /api/versionx /api/version/x /api/version/../upload/files /api/version%2f..%2fupload/files /api/ //api/pages; do
  expect "$path without a token" 401 "$path"
done
expect "a path that ends up at the version gets the version" "200 13371 GET /api/version $internet" /api/upload/files/../../version
for path in / /admin /admin/login /upload /_health /api /apix /content-manager/x /api/../admin /api/%2e%2e/admin; do
  expect "$path" 404 "$path"
  expect "$path with a token" 404 "$path" "${as_site[@]}"
done

echo "--- the VPN"
for header in X-Forwarded-For X-Real-IP Client-IP; do
  expect "/admin with $header: $vpn" 404 /admin -H "$header: $vpn"
done
expect "/admin with Forwarded" 404 /admin -H "Forwarded: for=$vpn"
check "/admin from the VPN" "200 13371 GET /admin $vpn" "$(ask $vpn $dev /admin)"
check "its caller can't pretend another address" "200 13371 POST /upload $vpn" "$(ask $vpn $dev /upload -X POST -d x -H 'X-Forwarded-For: 10.0.0.1')"
check "the API needs a token there too" 401 "$(ask $vpn $dev /api/upload/files)"

echo "--- token files that are wrong"
stage_works() { ask $internet cms.stage.ashutosh-pandey.com /api/pages -H "$(bearer "$(<$tokens/stage/site)")"; }
wrong() { # <what>, with the token files already changed
  check "$1: no token" 401 "$(ask $internet $dev /api/pages)"
  check "$1: an empty token" 401 "$(ask $internet $dev /api/pages -H 'Authorization: Bearer ')"
  check "$1: any token" 401 "$(ask $internet $dev /api/pages -H "$(bearer "$(openssl rand -hex 128)")")"
  check "$1: the old token" 401 "$(ask $internet $dev /api/pages "${as_site[@]}")"
  check "$1: stage still works" "200 13372 GET /api/pages $internet" "$(stage_works)"
}
rm "$tokens/dev/site" "$tokens/dev/draft"
wrong missing
for content in '' ' ' '*' "${site:0:255}" "$site"$'\n'"$site" '{"token":1}'; do
  printf '%s' "$content" | tee "$tokens/dev/site" >"$tokens/dev/draft"
  wrong "'${content:0:12}' (${#content} characters)"
done
new=$(openssl rand -hex 128)
echo "$new" >"$tokens/dev/site"
reaches "a new token counts at once" /api/pages -H "$(bearer "$new")"
expect "and the old one doesn't" 401 /api/pages "${as_site[@]}"

check "no token is in Caddy's log" 0 "$(grep -cE "$new|$site|$draft" "$dir/log")"
[ "$failed" -eq 0 ] || { echo "--- Caddy's log"; grep -v 'failed to read file' "$dir/log" | tail -20; }
exit "$failed"
