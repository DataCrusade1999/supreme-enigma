#!/usr/bin/env bash
# Sets up a CMS server on this machine and puts it through its life (#829): first start,
# update, failed update, backup, restore, and the copy from production to dev. Real:
# setup.sh, systemd, rootless podman, the registry, Strapi. Stand-ins: AWS (fake-aws.py),
# its signing helper, and cosign, which test/images.sh's images have no signatures for.
# It makes users and changes /etc, so it is for CI (cms-server.yml) and nothing else.
# Usage: check-server.sh <CMS image>
set -uo pipefail

[ "${CI:-}" = true ] || { echo "check-server.sh changes the machine it runs on: CI only" >&2; exit 2; }
from=$1
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../../.." && pwd)
fake=/var/tmp/fake-aws
image=localhost:5000/cms

failed=0
check() { # <what> <expected> <actual>
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: expected '$2', got '$3'"; failed=1; fi
}
yes() { # <what> <command>...
  local what=$1; shift
  if "$@" >/dev/null 2>&1; then echo "ok    $what"; else echo "FAIL  $what"; failed=1; fi
}
no() { # <what> <command>...
  local what=$1; shift
  if "$@" >/dev/null 2>&1; then echo "FAIL  $what"; failed=1; else echo "ok    $what"; fi
}
section() { echo "--- $* (${SECONDS}s)"; }
finish() {
  section end
  if [ "$failed" -ne 0 ]; then
    sudo journalctl --no-pager _UID=2001 + _UID=2003 | grep -vE 'http: (GET|POST|HEAD)|Reloading|autostart' | tail -200
    tail -20 /var/tmp/fake-aws.log
  fi
  exit "$failed"
}

as() { # <instance> <command>...
  local user=cms-$1; shift
  (cd / && sudo runuser -u "$user" -- env "HOME=/home/$user" "XDG_RUNTIME_DIR=/run/user/$(id -u "$user")" "$@")
}
unit() { # <instance> <update|backup>: waits, and fails if the script does
  # Its start count too: systemd refuses a sixth start within ten seconds.
  as "$1" systemctl --user reset-failed "cms-$2.service" 2>/dev/null
  as "$1" systemctl --user start "cms-$2.service"
}
sql() { as "$1" python3 -c 'import sqlite3, sys; print(*[r[0] for r in sqlite3.connect(sys.argv[1]).execute(sys.argv[2])], sep=",")' "/home/cms-$1/data/cms.db" "$2"; }
running() { as "$1" podman inspect cms --format '{{.ImageName}}' 2>/dev/null; }
images() { as "$1" podman images --format '{{.Digest}}' | sort -u | xargs; }
both() { printf '%s\n' "$@" | sort | xargs; }
digest() { skopeo inspect --no-tags --format '{{.Digest}}' "docker://$image:$1"; }
point() { skopeo copy --quiet --preserve-digests "docker://$image:$2" "docker://$image:$1"; } # <branch> <image>
parameter() { # <instance> <name> <value>: an empty value takes it out
  local file=$fake/parameters/$1.json
  jq --arg n "$2" --arg v "$3" 'if $v == "" then del(.[$n]) else .[$n] = $v end' "$file" >"$file.new" && mv "$file.new" "$file"
}
# Reads to the end: with pipefail, a grep that stops at the first match counts as a failure.
logged() { sudo journalctl --no-pager | grep -F -- "$1" >/dev/null; }
backups() { find "$fake/s3/data-prod/cms-backups" -type f 2>/dev/null | wc -l; }

section "a registry, AWS and the images"
docker run -d --name registry -p 127.0.0.1:5000:5000 registry:2 >/dev/null
printf '[[registry]]\nlocation = "localhost:5000"\ninsecure = true\n' | sudo tee /etc/containers/registries.conf.d/test.conf >/dev/null
bash "$here/images.sh" "$from" "$image" || exit 1
point dev v1; point main v1

mkdir -p "$fake/parameters" "$fake/s3"
for i in dev prod; do
  jq -n --arg k "$(openssl rand -base64 32)" --arg i "$i" '{"/cms/server/APP_KEYS": "\($k),\($k)", "/cms/server/API_TOKEN_SALT": "salt-\($i)-\($k)",
    "/cms/server/ADMIN_JWT_SECRET": "jwt-\($k)", "/cms/server/ENCRYPTION_KEY": $k}' >"$fake/parameters/$i.json"
done
python3 "$here/fake-aws.py" "$fake" 9000 2>/var/tmp/fake-aws.log &
# Containers take these names from the host. The last line keeps Caddy, which setup.sh
# starts with the real host names, from asking Let's Encrypt for certificates.
{
  echo "$(hostname -I | cut -d' ' -f1) fake-aws media-dev.fake-aws media-prod.fake-aws data-prod.fake-aws"
  echo "127.0.0.1 acme-v02.api.letsencrypt.org acme-staging-v02.api.letsencrypt.org"
} | sudo tee -a /etc/hosts >/dev/null

settings() { # <instance> <port> <branch> <signers>
  cat <<ENV
INSTANCE=$1
PORT=$2
BRANCH=$3
SIGNERS="$4"
MEDIA_BUCKET=media-$1
MEDIA_URL=http://media-$1.fake-aws:9000
TRUST_ANCHOR_ARN=arn:anchor
PROFILE_ARN=arn:profile
ROLE_ARN=arn:role/$1
IMAGE=$image
HEALTH_SECONDS=60
AWS_ENDPOINT_URL=http://fake-aws:9000
AWS_ENDPOINT_URL_S3=http://fake-aws:9000
ENV
}
sudo mkdir -p /etc/cms
echo VPN_PRIVATE_IP=10.0.0.2 | sudo tee /etc/cms/caddy.env >/dev/null
settings dev 13371 dev dev | sudo tee /etc/cms/cms-dev.env >/dev/null
settings stage 13372 stage stage | sudo tee /etc/cms/cms-stage.env >/dev/null
{ settings prod 13373 main "stage main"; echo BACKUP_BUCKET=data-prod; } | sudo tee /etc/cms/cms-prod.env >/dev/null

# The runner gives every user its own XDG_CONFIG_HOME, /home/runner/.config, where another
# user's systemd finds nothing. Oracle Linux sets none.
sudo sed -i '/^XDG_/d' /etc/environment

section "setup"
src=$(mktemp -d)
cp -r "$here/../." "$src/" && cp "$repo/infra/vpn/agent/requirements.txt" "$src/"
made() {
  sudo find /opt/cms/instance /opt/cms/*.sh /etc/cms /etc/caddy /etc/systemd/user/cms-* /etc/systemd/system/caddy.service \
    /etc/systemd/system/user-200?.slice.d /etc/tmpfiles.d/cms.conf /usr/local/bin/caddy /usr/local/bin/cosign /run/cms /run/cms-tokens \
    /home/cms-*/aws /home/cms-*/state -printf '%p %y %m %u:%g\n' -type f -exec sha256sum {} +
}
sudo bash "$src/setup.sh" "$src"; check "it runs" 0 $?
made >/var/tmp/first
sudo bash "$src/setup.sh" "$src"; check "it runs again" 0 $?
made >/var/tmp/second
check "the second run changes nothing" "" "$(diff /var/tmp/first /var/tmp/second)"
yes "Caddy runs" systemctl is-active caddy
check "each instance has a request for its own certificate" "subject=CN = cms-dev" "$(as dev openssl req -in /home/cms-dev/aws/csr.pem -noout -subject)"
check "dev's timers" "cms-credentials.timer cms-update.timer" "$(as dev systemctl --user list-unit-files --state=enabled --no-legend 'cms-*' | awk '{print $1}' | sort | xargs)"
check "prod is backed up too" "cms-backup.timer cms-credentials.timer cms-update.timer" "$(as prod systemctl --user list-unit-files --state=enabled --no-legend 'cms-*' | awk '{print $1}' | sort | xargs)"
no "dev can't read prod's home" as dev ls /home/cms-prod
no "dev can't read prod's secrets" as dev ls /run/cms/cms-prod
no "dev can't read prod's tokens" as dev ls /run/cms-tokens/prod
no "dev can't write prod's tokens" as dev touch /run/cms-tokens/prod/site
no "Caddy can't read an instance's home" sudo runuser -u caddy -- ls /home/cms-prod
sed 's/^\( *\)[0-9a-f]\{8\}\([0-9a-f]\{56,\}\)/\100000000\2/' "$src/install-tools.sh" >"$src/tampered.sh"
mkdir "$src/bin"
no "a program with another checksum is refused" bash "$src/tampered.sh" "$src/bin" cosign
check "and not installed" "" "$(ls "$src/bin")"
real=$(skopeo inspect --no-tags --format '{{.Digest}}' "docker://$from")
yes "the real cosign accepts the real image from dev" cosign verify "${from%:*}@$real" \
  --certificate-identity https://github.com/DataCrusade1999/supreme-enigma/.github/workflows/cms.yml@refs/heads/dev \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com

# From here on, runs are started by hand, not by the timers.
for i in dev stage prod; do as $i systemctl --user stop cms-credentials.timer cms-update.timer cms-backup.timer 2>/dev/null; done
sudo tee /usr/local/bin/aws_signing_helper >/dev/null <<'S'
#!/usr/bin/env bash
all="$*"
instance=${all##*arn:role/}
jq -n --arg i "${instance%% *}" --arg until "$(date -u -d '+1 hour' +%FT%TZ)" \
  '{Version: 1, AccessKeyId: "AKIAEXAMPLE", SecretAccessKey: "example", SessionToken: $i, Expiration: $until}'
S
sudo tee /usr/local/bin/cosign >/dev/null <<'S'
#!/usr/bin/env bash
echo "$*" >>/var/tmp/cosign/log || exit 1
! grep -qF -- "$(sed 's/.*refs.heads.\([a-z]*\) .*/\1/' <<<"$*")" /var/tmp/cosign/refuses
S
# A folder of its own: in /var/tmp itself Linux lets nobody write to another user's file.
mkdir -m 0777 /var/tmp/cosign
: >/var/tmp/cosign/log; : >/var/tmp/cosign/refuses
chmod 666 /var/tmp/cosign/log
signed_by() { sed -nE "s|^verify $image@$1 --certificate-identity https://github.com/DataCrusade1999/supreme-enigma/.github/workflows/cms.yml@refs/heads/([a-z]+) --certificate-oidc-issuer https://token.actions.githubusercontent.com\$|\1|p" /var/tmp/cosign/log | xargs; }

section "first start"
unit dev update
check "without a certificate nothing starts" "" "$(running dev)"
for i in dev prod; do as $i touch "/home/cms-$i/aws/cert.pem"; done
v1=$(digest v1)
point main broken
unit dev update & a=$!
unit prod update & b=$!
wait $a; check "dev starts" 0 $?
wait $b; check "a first image that is broken fails" 1 $?
yes "and leaves half a database" as prod test -e /home/cms-prod/data/cms.db
point main v1
unit prod update; check "the next image starts all the same" 0 $?
check "dev runs the image by digest" "$image@$v1" "$(running dev)"
check "prod runs the image by digest" "$image@$v1" "$(running prod)"
check "dev's signature for dev, stage's and main's for prod, by digest" "dev main stage" "$(signed_by "$v1" | xargs -n1 | sort | xargs)"
check "nothing else was asked of cosign, but for the broken one" 5 "$(wc -l </var/tmp/cosign/log)"
check "its files can't be changed, and it has no privileges" "true []" "$(as dev podman inspect cms --format '{{.HostConfig.ReadonlyRootfs}} {{.EffectiveCaps}}')"
check "the container has the credentials, not the key" credentials.json "$(as dev podman exec cms ls /run/aws)"
check "it listens on this machine only" 127.0.0.1:13371 "$(ss -Hltn 'sport = :13371' | awk '{print $4}')"
check "its secrets are its user's only" "600 cms-dev" "$(sudo stat -c '%a %U' /run/cms/cms-dev/env)"
check "without tokens, Caddy gets empty files" "0 0" "$(sudo stat -c %s /run/cms-tokens/dev/site /run/cms-tokens/dev/draft | xargs)"
# Nothing after this means anything if the two don't run.
[ "$failed" -eq 0 ] || finish

https=(-H 'X-Forwarded-Proto: https')
declare -A port=([dev]=13371 [prod]=13373) admin password=([dev]="Aa1$(openssl rand -hex 12)" [prod]="Aa1$(openssl rand -hex 12)")
sign_in() { # <instance> [whose account]
  curl -s "${https[@]}" --json "{\"email\":\"${2:-$1}@example.com\",\"password\":\"${password[${2:-$1}]}\"}" "http://127.0.0.1:${port[$1]}/admin/login" |
    jq -r '.data.token // .data.accessToken // empty'
}
call() { # <instance> <path> [curl arguments], as the signed-in owner
  local i=$1 path=$2; shift 2
  curl -s "${https[@]}" -H "Authorization: Bearer ${admin[$i]}" "$@" "http://127.0.0.1:${port[$i]}$path"
}
api() { curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $2" "http://127.0.0.1:${port[$1]}$3"; }
ready() { for _ in $(seq 60); do [ "$(api "$1" x /_health)" = 204 ] && return; sleep 1; done; return 1; }
declare -A token
for i in dev prod; do
  as $i podman exec cms node_modules/.bin/strapi admin:create-user --email=$i@example.com --password="${password[$i]}" --firstname=$i >/dev/null 2>&1
  admin[$i]=$(sign_in $i)
  token[$i]=$(call $i /admin/api-tokens --json '{"name":"site","description":"","type":"read-only","lifespan":null}' | jq -r .data.accessKey)
done
# 64 by 64 pixels of noise. Strapi's export crashes when all pictures together are under
# 1 KB: it counts their sizes, which are in KB, as bytes, and has no unit for less than one.
python3 - /var/tmp/dot.png <<'PY'
import os, struct, sys, zlib
def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
rows = b"".join(b"\0" + os.urandom(64 * 3) for _ in range(64))
open(sys.argv[1], "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 64, 64, 8, 2, 0, 0, 0))
                              + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))
PY
picture=$(call prod /upload -F 'files=@/var/tmp/dot.png;type=image/png' | jq -r '.[0].url')
check "a picture goes to prod's bucket" "http://media-prod.fake-aws:9000" "${picture%/*}"
note=$(call prod /content-manager/collection-types/api::note.note --json "{\"title\":\"first\",\"text\":\"see $picture\"}" | jq -r .data.documentId)
call prod "/content-manager/collection-types/api::note.note/$note/actions/publish" --json '{}' >/dev/null
check "prod has a note" 200 "$(api prod "${token[prod]}" "/api/notes/$note")"

section "tokens and secrets"
parameter prod /cms/SITE_TOKEN "${token[prod]}"
parameter prod /cms/DRAFT_TOKEN 'not*a*token'
as prod bash -c 'exec 9>~/state/lock; flock 9; sleep 20' & sleep 1
before=$(as prod podman inspect cms --format '{{.Id}}')
no "a restart for a new token waits for a copy or an update, and gives up" as prod env LOCK_SECONDS=2 /opt/cms/instance/cms-restart.sh
check "so Strapi kept running" "$before" "$(as prod podman inspect cms --format '{{.Id}}')"
wait $!
as prod mkdir /home/cms-prod/state/pending
no "nor does it restart an image on trial" as prod /opt/cms/instance/cms-restart.sh
as prod rmdir /home/cms-prod/state/pending
yes "then it restarts" as prod /opt/cms/instance/cms-restart.sh
# What `sudo runuser` gives on Oracle Linux, as the runbook's commands use it.
yes "a command by hand finds the programs in /usr/local/bin" as prod env PATH=/sbin:/bin:/usr/sbin:/usr/bin /opt/cms/instance/cms-credentials.sh
check "the token reaches Caddy" "${token[prod]}" "$(sudo runuser -u caddy -- cat /run/cms-tokens/prod/site)"
check "one that is no token doesn't" "" "$(sudo runuser -u caddy -- cat /run/cms-tokens/prod/draft)"
key=$(jq -r '."/cms/server/APP_KEYS"' "$fake/parameters/dev.json")
parameter dev /cms/server/APP_KEYS ''
parameter dev /cms/SITE_TOKEN "${token[dev]}"
as dev timeout 15 systemctl --user restart cms.service; check "without a secret it doesn't start" "" "$(running dev)"
check "and Caddy keeps no token" 0 "$(sudo stat -c %s /run/cms-tokens/dev/site)"
yes "the log says which" logged "/cms/server/APP_KEYS is not in Parameter Store"
parameter dev /cms/server/APP_KEYS "$key"
ready dev; check "it starts by itself once the secret is back" "$image@$v1" "$(running dev)"

section "updates"
before=$(as prod podman inspect cms --format '{{.State.StartedAt}}')
unit prod update; check "with nothing new, prod isn't touched" "$before" "$(as prod podman inspect cms --format '{{.State.StartedAt}}')"
sudo sed -i 's/^ContainerName=cms$/&\nLabel=changed=yes/' /opt/cms/instance/cms.container
unit prod update; check "a change to cms.container reaches a running instance" yes "$(as prod podman inspect cms --format '{{.Config.Labels.changed}}')"
ready prod
before=$(as prod podman inspect cms --format '{{.State.StartedAt}}')
unit prod update; check "once" "$before" "$(as prod podman inspect cms --format '{{.State.StartedAt}}')"
point main v2; v2=$(digest v2)
echo main >/var/tmp/cosign/refuses
no "an image without main's signature is refused" unit prod update
echo stage >/var/tmp/cosign/refuses
no "an image without stage's signature is refused" unit prod update
: >/var/tmp/cosign/refuses
echo "PUT data-prod" >"$fake/deny"
no "without a backup there is no update" unit prod update
rm "$fake/deny"
check "prod went on running through all three" "$image@$v1 $before" "$(running prod) $(as prod podman inspect cms --format '{{.State.StartedAt}}')"
had=$(backups)
unit prod update; check "the update works" "0 $image@$v2" "$? $(running prod)"
check "after one backup" $((had + 1)) "$(backups)"
check "and the note is there" 200 "$(api prod "${token[prod]}" "/api/notes/$note")"
check "the image before stays, as the last known good one" "$(both "$v1" "$v2") $v1" "$(images prod) $(as prod cat /home/cms-prod/state/previous/from)"
yes "with its database" as prod test -s /home/cms-prod/state/previous/cms.db

point main broken; broken=$(digest broken)
unit prod update; check "an image that was refused stays refused" "0 $image@$v2" "$? $(running prod)"
as prod rm /home/cms-prod/state/refused
echo "PUT data-prod" >"$fake/deny"
no "without a backup there is no update here either" unit prod update
rm "$fake/deny"
check "and the last known good image is still there" "$(both "$v1" "$v2")" "$(images prod)"
no "a broken image fails the update" unit prod update
yes "the last known good image's database outlives that" as prod test -s /home/cms-prod/state/previous/cms.db
check "prod is back on the image before" "$image@$v2" "$(running prod)"
check "and the broken one is deleted" "$v2" "$(images prod)"
check "with the database before" "first,first" "$(sql prod 'SELECT title FROM notes')"
asked=$(wc -l </var/tmp/cosign/log)
unit prod update; check "the broken one isn't tried again" "0 $asked" "$? $(wc -l </var/tmp/cosign/log)"

as prod rm /home/cms-prod/state/refused
unit prod update & a=$!
for _ in $(seq 60); do [ "$(running prod)" = "$image@$broken" ] && break; sleep 0.5; done
check "an update that is killed halfway" "$image@$broken" "$(running prod)"
as prod systemctl --user kill --signal=KILL cms-update.service; wait $a
check "a restore waits until that is settled" "cms-prod: an update is unfinished: try again in 5 minutes" "$(as prod /opt/cms/instance/cms-restore.sh 2>&1)"
no "is judged by the next run" unit prod update
check "which goes back too" "$image@$v2 first,first" "$(running prod) $(sql prod 'SELECT title FROM notes')"
ready prod
as prod podman pull --quiet "$image@$v1" >/dev/null
as prod sh -c 'mkdir "$HOME/state/pending" && echo "$1" >"$HOME/state/pending/to" && echo "$2" >"$HOME/state/pending/from"' _ "$v1" "$v2"
unit prod update; check "one that is killed before the new image is in place gets it" "$image@$v1 $v1" "$(running prod) $(as prod cat /home/cms-prod/state/current)"
point main v2
unit prod update; check "and then the next one" "$image@$v2" "$(running prod)"
check "never more than two images are left" "$(both "$v1" "$v2")" "$(images prod)"
no "nor a container that only made the copy" as prod podman container exists cms-copy

section "backup and restore"
as prod python3 -c 'import sqlite3, time
db = sqlite3.connect("/home/cms-prod/data/cms.db", timeout=30); db.execute("CREATE TABLE busy (n)")
end = time.time() + 15
while time.time() < end: db.execute("INSERT INTO busy VALUES (1)"); db.commit()
db.execute("DROP TABLE busy"); db.commit()' & a=$!
sleep 1
had=$(backups)
unit prod backup; check "a backup works while the database is written to" "0 $((had + 1))" "$? $(backups)"
wait $a
call prod "/content-manager/collection-types/api::note.note/$note" -X DELETE >/dev/null
check "a note that is deleted" 404 "$(api prod "${token[prod]}" "/api/notes/$note")"
as prod /opt/cms/instance/cms-restore.sh; check "restoring works" 0 $?
check "brings the note back" 200 "$(api prod "${token[prod]}" "/api/notes/$note")"
yes "keeps the database it replaced" as prod test -s /home/cms-prod/state/replaced/cms.db
as prod systemctl --user stop cms.service
as prod sh -c 'rm -f "$HOME"/data/cms.db-*; head -c 100000 /dev/urandom >"$HOME/data/cms.db"'
as prod /opt/cms/instance/cms-restore.sh; check "restoring works when the database is damaged" "0 200" "$? $(api prod "${token[prod]}" "/api/notes/$note")"
admin[prod]=$(sign_in prod)
yes "and the owner can still sign in" test -n "${admin[prod]}"
echo damaged >"$fake/s3/data-prod/cms-backups/9999-damaged.db.gz"
before=$(as prod podman inspect cms --format '{{.State.StartedAt}}')
no "a damaged backup is refused" as prod /opt/cms/instance/cms-restore.sh
head -c 100000 /dev/urandom | gzip >"$fake/s3/data-prod/cms-backups/9999-damaged.db.gz"
no "and one that isn't a database" as prod /opt/cms/instance/cms-restore.sh
check "before anything is stopped" "$before" "$(as prod podman inspect cms --format '{{.State.StartedAt}}')"
rm "$fake/s3/data-prod/cms-backups/9999-damaged.db.gz"
no "dev has no backups to restore" as dev /opt/cms/instance/cms-restore.sh

section "the copy"
copy() { sudo bash /opt/cms/cms-copy.sh "$@"; }
no "never into prod" copy prod
rows=$(sql prod 'SELECT count(*) FROM notes')
copy dev; check "it works" 0 $?
check "dev has the note" "$rows" "$(sql dev 'SELECT count(*) FROM notes')"
check "with dev's address in its text" "see http://media-dev.fake-aws:9000/${picture##*/}" "$(sql dev 'SELECT text FROM notes LIMIT 1')"
check "prod's address is nowhere in dev" 0 "$(as dev grep -c media-prod /home/cms-dev/data/cms.db)"
yes "dev's bucket has the picture" cmp "$fake/s3/media-prod/${picture##*/}" "$fake/s3/media-dev/${picture##*/}"
check "dev's token works" 200 "$(api dev "${token[dev]}" "/api/notes/$note")"
check "prod's token doesn't" 401 "$(api dev "${token[prod]}" "/api/notes/$note")"
yes "dev's owner can sign in" test -n "$(sign_in dev)"
check "prod's can't" "" "$(sign_in dev prod)"
check "prod is as it was" "$rows $image@$v2" "$(sql prod 'SELECT count(*) FROM notes') $(running prod)"
check "nothing is left of the export" "" "$(sudo sh -c 'ls -d /home/cms-*/data/export /home/cms-*/data/import' 2>/dev/null)"

echo "PUT media-dev" >"$fake/deny"
no "an import that fails halfway" copy dev
rm "$fake/deny"
ready dev; check "leaves dev's content" "$rows 200" "$(sql dev 'SELECT count(*) FROM notes') $(api dev "${token[dev]}" "/api/notes/$note")"
yes "and another copy repairs it" copy dev
as dev python3 -c 'import sqlite3; db = sqlite3.connect("/home/cms-dev/data/cms.db", timeout=30); db.execute("UPDATE notes SET title = ?", ["of dev"]); db.commit()'
copy dev & a=$!
for _ in $(seq 300); do [ "$(sql dev 'SELECT title FROM notes' 2>/dev/null)" = "of dev,of dev" ] || break; sleep 0.2; done
check "a copy that is cut off when dev's content is gone" 0 "$(sql dev "SELECT count(*) FROM notes WHERE title = 'of dev'")"
sudo pkill -HUP -u cms-dev -f 'bash /opt/cms/instance/cms-import.sh'
wait $a
ready dev; check "puts it back" "of dev,of dev 200" "$(sql dev 'SELECT title FROM notes') $(api dev "${token[dev]}" "/api/notes/$note")"
no "and leaves nothing running" as dev podman container exists cms-import

point dev schema
yes "dev moves to other content types" unit dev update
before=$(as dev podman inspect cms --format '{{.State.StartedAt}}')
check "the copy is refused and says why" "  api::note.note" "$(copy dev 2>&1 | grep '^  ')"
check "before dev is stopped" "$before" "$(as dev podman inspect cms --format '{{.State.StartedAt}}')"

section "accounts"
check "each instance used only its own buckets" "" "$(awk '$1 != "None" { split($3, p, "/"); if (p[1] !~ "-" $1 "$") print }' "$fake/requests" | sort -u)"
leaked=0
for i in dev prod; do
  while read -r secret; do logged "$secret" && leaked=1; done < <(jq -r '.[]' "$fake/parameters/$i.json")
done
check "no secret is in the log" 0 $leaked

finish
